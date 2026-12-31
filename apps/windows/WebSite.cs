using System;
using System.Text.RegularExpressions;

namespace TangWong {
    internal static class WebSite {
        internal const string Production = "https://tangwong.biggo-analytics.dev";
        internal const string Probe = "https://tangwong.biggo-analytics-tech.workers.dev";
        internal const string Callback = "dev.biggo-analytics.tangwong://auth";
        internal static string Origin { get; set; } = Production;
        internal static string Home => Origin + "/";
        internal static bool Owned(string raw) => raw != null && raw.Length <= 2048 &&
            raw.StartsWith(Home, StringComparison.Ordinal) && !raw.Contains("\\") &&
            Uri.TryCreate(raw, UriKind.Absolute, out var uri) && uri.GetLeftPart(UriPartial.Authority) == Origin;
        internal static bool House(string url) => Owned(url) &&
            Regex.IsMatch(url.Substring(Origin.Length), @"\A/h/[a-z0-9]{10}/?(?:[?#].*)?\z");
        internal static bool Page(string url) => House(url) || (Owned(url) &&
            Regex.IsMatch(url.Substring(Origin.Length), @"\A/(?:privacy/?|updates/?|pricing/?)?(?:[?#].*)?\z"));
        internal static bool Link(string url) => House(url) && url.Length <= 256 && Regex.IsMatch(
            url.Substring(Origin.Length), @"\A/h/[a-z0-9]{10}/?(?:\?(?:invite=\d{9,11}\.[A-Za-z0-9_-]{43}|task=\d{1,12}\.\d{1,12}|meet=(?:meet|rm[1-9][0-9]{0,14})|table=[a-z]{2,8}-[1-9][0-9]{0,3}|event=[1-9][0-9]{0,15}|visit=[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|m=(?:c\d{1,9}|d[A-Za-z0-9_]{1,64}-[A-Za-z0-9_]{1,64})-\d{1,12}))?\z");
        internal static bool Attachment(string url) => Owned(url) &&
            Regex.IsMatch(url.Substring(Origin.Length), @"\A/api/houses/[a-z0-9]{10}/files/f[A-Za-z0-9]{15}\z");
        internal static bool External(string raw) => Uri.TryCreate(raw, UriKind.Absolute, out var uri) &&
            uri.Scheme == Uri.UriSchemeHttps && uri.UserInfo == "" && uri.Host != new Uri(Origin).Host;
        internal static bool Destination(string next) => !string.IsNullOrEmpty(next) && next.Length <= 200 &&
            !next.Contains("#") && Page(Origin + next) && (next == "/" || next.StartsWith("/?") || House(Origin + next));
        internal static bool Login(string url, out string provider, out string next) {
            provider = next = null;
            if (!Owned(url)) return false;
            var match = Regex.Match(url.Substring(Origin.Length),
                @"\A/api/auth/(line|google|facebook|discord|microsoft|github)/start\?next=([^&#]+)\z");
            if (!match.Success) return false;
            provider = match.Groups[1].Value;
            next = Uri.UnescapeDataString(match.Groups[2].Value);
            return Destination(next);
        }
        internal static string Code(string url) {
            var m = Regex.Match(url ?? "", @"\Adev\.biggo-analytics\.tangwong://auth\?code=([A-Za-z0-9_-]{43})\z");
            return m.Success ? m.Groups[1].Value : null;
        }
    }
}
