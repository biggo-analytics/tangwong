using System;
using System.Collections.Generic;
using System.Linq;
using System.Web.Script.Serialization;

namespace TangWong {
    /// <summary>
    /// What the page tells the app when someone calls or asks for the person: a kind, the sender's name and a time.
    /// Anything else is dropped, and the words shown are built here from the closed set of kinds.
    /// </summary>
    internal sealed class CallNotice {
        internal const int MaxName = 40;
        static readonly string[] Kinds = { "call", "poke", "knock", "invite", "missed" };
        internal string Kind { get; private set; }
        internal string Who { get; private set; }

        internal static CallNotice Parse(string json) {
            if (string.IsNullOrEmpty(json) || json.Length > 512) return null;
            Dictionary<string, object> dict;
            try { dict = new JavaScriptSerializer().DeserializeObject(json) as Dictionary<string, object>; }
            catch { return null; }
            if (dict == null || dict.Count != 3 || !dict.TryGetValue("kind", out var kind) ||
                !dict.TryGetValue("who", out var who) || !dict.TryGetValue("at", out var at)) return null;
            var name = who as string;
            if (!(kind is string k) || !Kinds.Contains(k) || name == null ||
                !(at is int || at is long || at is decimal || at is double)) return null;
            name = new string(name.Where(c => !char.IsControl(c)).ToArray()).Trim();
            if (name.Length == 0) return null;
            if (name.Length > MaxName) name = name.Substring(0, MaxName);
            return new CallNotice { Kind = k, Who = name };
        }

        internal string Title {
            get {
                switch (Kind) {
                    case "call": return Who + " · โทรหาคุณ";
                    case "poke": return Who + " · เรียกคุณ";
                    case "knock": return Who + " · เคาะประตู";
                    case "invite": return Who + " · ชวนคุณ";
                    default: return "สายที่ไม่ได้รับจาก " + Who;
                }
            }
        }

        internal string Body {
            get {
                switch (Kind) {
                    case "call": return "ชวนคุยส่วนตัว แตะเพื่อรับสาย";
                    case "poke": return "อยากให้ไปคุยด้วย";
                    case "knock": return "รออยู่หน้าห้อง รอคุณเปิดให้";
                    case "invite": return "มีคำชวนใหม่ในตั้งวง";
                    default: return "แตะเพื่อกลับไปที่ตั้งวง";
                }
            }
        }

        /// <summary>A ringing notice keeps the taskbar button flashing until the window is used; a missed call flashes briefly.</summary>
        internal bool Urgent => Kind != "missed";
    }
}
