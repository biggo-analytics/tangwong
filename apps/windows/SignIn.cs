using Microsoft.Web.WebView2.Core;
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

namespace TangWong {
    // The identity provider runs in the system browser. No WebView cookie or verifier leaves the app in a URL.
    internal sealed class SignIn {
        readonly Stopwatch timer = Stopwatch.StartNew();
        readonly CoreWebView2CookieManager cookies;
        readonly string verifier;
        string previous;
        static readonly HttpClient client = new HttpClient(new HttpClientHandler {
            AllowAutoRedirect = false, UseCookies = false
        }) { Timeout = TimeSpan.FromSeconds(25), MaxResponseContentBufferSize = 32768 };

        static string Encode(byte[] bytes) => Convert.ToBase64String(bytes).TrimEnd('=').Replace('+','-').Replace('/','_');
        internal SignIn(CoreWebView2 web) {
            cookies = web.CookieManager;
            byte[] bytes = new byte[32];
            using (var rng = RandomNumberGenerator.Create()) rng.GetBytes(bytes);
            verifier = Encode(bytes);
        }

        async Task<string> Session() {
            var list = await cookies.GetCookiesAsync(WebSite.Home);
            return list.SingleOrDefault(c => c.Name == "tw_session" && c.IsSecure && c.IsHttpOnly && c.Path == "/")?.Value;
        }

        async Task<(string path, string header)> Post(string route, object body, string field) {
            var json = new JavaScriptSerializer();
            using (var req = new HttpRequestMessage(HttpMethod.Post, WebSite.Origin + "/api/apple/" + route)) {
                req.Headers.Add("Origin", WebSite.Origin);
                if (previous != null) req.Headers.Add("Cookie", "tw_session=" + previous);
                req.Content = new StringContent(json.Serialize(body), Encoding.UTF8, "application/json");
                using (var res = await client.SendAsync(req)) {
                    if ((int)res.StatusCode != 200 || res.Content.Headers.ContentType?.MediaType != "application/json")
                        throw new InvalidOperationException();
                    var reply = json.Deserialize<Dictionary<string,string>>(await res.Content.ReadAsStringAsync());
                    return (reply[field], res.Headers.TryGetValues("Set-Cookie", out var headers) ? headers.Single() : null);
                }
            }
        }

        internal async Task<string> Start(string provider, string next) {
            previous = await Session();
            string challenge;
            using (var hash = SHA256.Create()) challenge = Encode(hash.ComputeHash(Encoding.ASCII.GetBytes(verifier)));
            var reply = await Post("start", new { provider, next, challenge }, "path");
            if (!Regex.IsMatch(reply.path, @"\A/api/apple/authorize\?ticket=[A-Za-z0-9_-]{43}\z"))
                throw new InvalidOperationException();
            return WebSite.Origin + reply.path;
        }

        internal async Task<string> Finish(string code) {
            if (timer.Elapsed.TotalMinutes >= 10 || previous != await Session()) throw new InvalidOperationException();
            var reply = await Post("finish", new { code, verifier }, "next");
            if (previous != await Session() || !WebSite.Destination(reply.path)) throw new InvalidOperationException();
            var m = Regex.Match(reply.header ?? "",
                @"\Atw_session=([A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}); Path=/; Max-Age=([0-9]{1,9}); HttpOnly; SameSite=Lax; Secure\z");
            if (!m.Success) throw new InvalidOperationException();
            var cookie = cookies.CreateCookie("tw_session", m.Groups[1].Value, new Uri(WebSite.Origin).Host, "/");
            cookie.IsSecure = cookie.IsHttpOnly = true;
            cookie.SameSite = CoreWebView2CookieSameSiteKind.Lax;
            cookie.Expires = DateTime.UtcNow.AddSeconds(int.Parse(m.Groups[2].Value));
            cookies.AddOrUpdateCookie(cookie);
            return WebSite.Origin + reply.path;
        }
    }
}
