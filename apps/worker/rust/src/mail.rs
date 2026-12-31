//! A notice as a mail (ADR 0055): HTML, plain text, and when a mail that did not go out is tried again.
//! Addresses, permissions, the queue and the sending stay on the host.
//!
//! The fields of a mail, by tag. Those of one kind keep their order.
//! `b` service · `h` house · `p` preview line · `t` title · `l` a line · `f` + `v` a fact and its value ·
//! `a` + `u` button and address · `c` a code to type · `n` note · `w` why it was sent · `s` + `S` settings address and
//! name · `x` + `X` stop address and name
use crate::text::{clean, fields, with_text};
use std::fmt::Write;

const FONT: &str = "font-family:Anuphan,'Noto Sans Thai','Leelawadee UI',Thonburi,-apple-system,'Segoe UI',sans-serif";

/// Mail programs turn `name.example` into a link. A name somebody typed must never become one in a mail from us, so an
/// invisible space goes after the dot of anything that looks like an address. The button is the only way on. A Thai
/// abbreviation ("ม.ค.") is left alone.
fn plain(text: &str, mut push: impl FnMut(char)) {
    let mut before = ' ';
    let mut chars = clean(text).peekable();
    while let Some(c) = chars.next() {
        push(c);
        let next = chars.peek().copied().unwrap_or(' ');
        if (c == '.' && before.is_alphanumeric() && next.is_ascii_alphabetic())
            || (c == ':' && next == '/')
            || (c == '@' && !before.is_whitespace())
        {
            push('\u{200b}');
        }
        before = c;
    }
}

fn escape(c: char, out: &mut String) {
    match c {
        '&' => out.push_str("&amp;"),
        '<' => out.push_str("&lt;"),
        '>' => out.push_str("&gt;"),
        '"' => out.push_str("&quot;"),
        '\'' => out.push_str("&#39;"),
        '\n' => out.push_str("<br>"),
        c => out.push(c),
    }
}

fn html(text: &str) -> String {
    let mut out = String::with_capacity(text.len() + 16);
    plain(text, |c| escape(c, &mut out));
    out
}

/// Only the site's own pages. The host builds them; anything else is a mistake, and the whole mail is refused.
fn link(url: &str) -> Option<String> {
    let site = ["https://", "http://127.0.0.1", "http://localhost"];
    if !site.iter().any(|start| url.starts_with(start))
        || url.chars().any(|c| c.is_whitespace() || c.is_control())
    {
        return None;
    }
    let mut out = String::with_capacity(url.len() + 16);
    url.chars().for_each(|c| escape(c, &mut out));
    Some(out)
}

struct Mail<'a> {
    parts: Vec<(u8, &'a str)>,
}

impl<'a> Mail<'a> {
    fn read(input: &'a [u8]) -> Option<Self> {
        let mail = Self {
            parts: fields(input)?,
        };
        // a mail without a service, a title and a reason is a mistake of the host
        (!mail.one(b'b').is_empty() && !mail.one(b't').is_empty() && !mail.one(b'w').is_empty())
            .then_some(mail)
    }
    fn one(&self, tag: u8) -> &'a str {
        self.parts
            .iter()
            .find(|part| part.0 == tag)
            .map_or("", |part| part.1)
    }
    fn all(&self, tag: u8) -> impl Iterator<Item = &'a str> + '_ {
        self.parts
            .iter()
            .filter(move |part| part.0 == tag)
            .map(|part| part.1)
    }
    /// Name and value side by side. A name without its value is left out.
    fn facts(&self) -> impl Iterator<Item = (&'a str, &'a str)> + '_ {
        self.parts
            .windows(2)
            .filter(|pair| pair[0].0 == b'f' && pair[1].0 == b'v')
            .map(|pair| (pair[0].1, pair[1].1))
    }
}

/// The page in HTML. Mail programs know tables and inline styles, and little else.
#[no_mangle]
pub extern "C" fn mail_html() -> i32 {
    with_text(|input, out| page(&Mail::read(input)?, out))
}

fn page(mail: &Mail, out: &mut String) -> Option<()> {
    let table = "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\"";
    let title = html(mail.one(b't'));
    write!(
        out,
        "<!doctype html><html lang=\"th\"><head><meta charset=\"utf-8\">\
         <meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\
         <meta name=\"color-scheme\" content=\"light\"><meta name=\"supported-color-schemes\" content=\"light\">\
         <meta name=\"format-detection\" content=\"telephone=no,date=no,address=no,email=no,url=no\">\
         <title>{title}</title></head>\
         <body style=\"margin:0;padding:0;background:#f3f2ee;-webkit-text-size-adjust:100%\">"
    )
    .ok()?;
    let preview = mail.one(b'p');
    if !preview.is_empty() {
        // the line that a list of mails shows beside the subject. The spaces keep the text below out of it.
        write!(
            out,
            "<div style=\"display:none;max-height:0;overflow:hidden;opacity:0\">{}{}</div>",
            html(preview),
            "&#847;&zwnj;&nbsp;".repeat(60)
        )
        .ok()?;
    }
    write!(
        out,
        "{table} style=\"background:#f3f2ee\"><tr><td align=\"center\" style=\"padding:24px 12px\">\
         {table} style=\"max-width:560px;background:#ffffff;border:2px solid #252a47;border-radius:16px;\
         border-collapse:separate;overflow:hidden\"><tr><td style=\"background:#dcebfa;padding:14px 24px;\
         border-radius:14px 14px 0 0;{FONT};font-size:15px;line-height:1.5;color:#252a47\">\
         <strong style=\"font-size:18px\">{}</strong>",
        html(mail.one(b'b'))
    )
    .ok()?;
    if !mail.one(b'h').is_empty() {
        write!(
            out,
            "<span style=\"color:#5b617c\"> · {}</span>",
            html(mail.one(b'h'))
        )
        .ok()?;
    }
    out.push_str("</td></tr>");
    ground(table, out);
    write!(
        out,
        "<tr><td style=\"padding:24px;{FONT};font-size:16px;line-height:1.65;color:#252a47\">\
         <h1 style=\"margin:0 0 12px;font-size:21px;line-height:1.4;font-weight:700;color:#252a47\">{title}</h1>"
    )
    .ok()?;
    for line in mail.all(b'l') {
        write!(out, "<p style=\"margin:0 0 12px\">{}</p>", html(line)).ok()?;
    }
    let code = mail.one(b'c');
    if !code.is_empty() {
        write!(
            out,
            "<p style=\"margin:16px 0;padding:14px 8px;background:#ececfd;border:2px solid #252a47;border-radius:12px;\
             text-align:center;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:30px;line-height:1.2;\
             letter-spacing:6px;font-weight:700;color:#252a47\">{}</p>",
            html(code)
        )
        .ok()?;
    }
    let mut facts = mail.facts().peekable();
    if facts.peek().is_some() {
        write!(
            out,
            "{table} style=\"margin:4px 0 16px;background:#f5f4f0;border-radius:12px;border-collapse:separate\">"
        )
        .ok()?;
        for (name, value) in facts {
            write!(
                out,
                "<tr><td valign=\"top\" style=\"padding:8px 8px 8px 16px;width:32%;{FONT};font-size:14px;line-height:1.6;\
                 color:#5b617c\">{}</td><td valign=\"top\" style=\"padding:8px 16px 8px 8px;{FONT};font-size:15px;\
                 line-height:1.6;color:#252a47\">{}</td></tr>",
                html(name),
                html(value)
            )
            .ok()?;
        }
        out.push_str("</table>");
    }
    if !mail.one(b'u').is_empty() {
        write!(
            out,
            "<table role=\"presentation\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"margin:4px 0 8px\"><tr>\
             <td style=\"background:#4a4fe0;border-radius:12px\"><a href=\"{}\" target=\"_blank\" rel=\"noopener\" \
             style=\"display:inline-block;padding:12px 22px;{FONT};font-size:16px;line-height:1.4;font-weight:700;\
             color:#ffffff;text-decoration:none\">{}</a></td></tr></table>",
            link(mail.one(b'u'))?,
            html(mail.one(b'a'))
        )
        .ok()?;
    }
    for note in mail.all(b'n') {
        write!(
            out,
            "<p style=\"margin:12px 0 0;font-size:14px;line-height:1.6;color:#5b617c\">{}</p>",
            html(note)
        )
        .ok()?;
    }
    write!(
        out,
        "</td></tr></table>{table} style=\"max-width:560px\"><tr><td align=\"center\" style=\"padding:16px 24px 0;{FONT};\
         font-size:13px;line-height:1.6;color:#5b617c\">{}",
        html(mail.one(b'w'))
    )
    .ok()?;
    let mut lead = "<br>";
    for (address, name) in [(b's', b'S'), (b'x', b'X')] {
        if !mail.one(address).is_empty() {
            write!(
                out,
                "{lead}<a href=\"{}\" target=\"_blank\" rel=\"noopener\" style=\"color:#4a4fe0\">{}</a>",
                link(mail.one(address))?,
                html(mail.one(name))
            )
            .ok()?;
            lead = " · ";
        }
    }
    out.push_str("</td></tr></table></td></tr></table></body></html>");
    Some(())
}

/// The strip of grass under the sky, as in the house: square cells, no picture to load.
fn ground(table: &str, out: &mut String) {
    let _ = write!(
        out,
        "<tr><td style=\"padding:0;font-size:0;line-height:0\">{table}><tr>"
    );
    for i in 0..28 {
        let shade = if i * i % 7 == 2 || i % 5 == 0 {
            "#5fb878"
        } else {
            "#74c98b"
        };
        let _ = write!(out, "<td height=\"8\" bgcolor=\"{shade}\" style=\"height:8px;font-size:0;line-height:0\">&nbsp;</td>");
    }
    out.push_str("</tr></table></td></tr>");
}

/// The same mail as plain text, for programs that show no HTML.
#[no_mangle]
pub extern "C" fn mail_text() -> i32 {
    with_text(|input, out| words(&Mail::read(input)?, out))
}

fn words(mail: &Mail, out: &mut String) -> Option<()> {
    let put = |text: &str, out: &mut String| plain(text, |c| out.push(c));
    put(mail.one(b'b'), out);
    if !mail.one(b'h').is_empty() {
        out.push_str(" · ");
        put(mail.one(b'h'), out);
    }
    out.push_str("\n\n");
    put(mail.one(b't'), out);
    out.push('\n');
    for line in mail.all(b'l') {
        out.push('\n');
        put(line, out);
        out.push('\n');
    }
    if !mail.one(b'c').is_empty() {
        out.push('\n');
        put(mail.one(b'c'), out);
        out.push('\n');
    }
    let mut lead = "\n";
    for (name, value) in mail.facts() {
        out.push_str(lead);
        put(name, out);
        out.push_str(": ");
        put(value, out);
        out.push('\n');
        lead = "";
    }
    if !mail.one(b'u').is_empty() {
        link(mail.one(b'u'))?;
        out.push('\n');
        put(mail.one(b'a'), out);
        write!(out, ":\n{}\n", mail.one(b'u')).ok()?;
    }
    for note in mail.all(b'n') {
        out.push('\n');
        put(note, out);
        out.push('\n');
    }
    out.push_str("\n-- \n");
    put(mail.one(b'w'), out);
    out.push('\n');
    for (address, name) in [(b's', b'S'), (b'x', b'X')] {
        if !mail.one(address).is_empty() {
            link(mail.one(address))?;
            put(mail.one(name), out);
            writeln!(out, ": {}", mail.one(address)).ok()?;
        }
    }
    Some(())
}

/// Minutes until a mail that did not go out is tried again, or -1 when it is given up.
/// `kind`: 0 the service was busy or out of reach · 1 today's number is used up · 2 this site may not send yet.
/// `left` is how many minutes the mail is still worth sending.
#[no_mangle]
pub extern "C" fn mail_retry(kind: u32, tries: u32, left: f64) -> i32 {
    const STEPS: [i32; 6] = [1, 5, 30, 120, 360, 720];
    let wait = match kind {
        // waiting for a new day or for the operator is nobody's failure, so it does not use up the tries
        1 | 2 => 60,
        _ => match STEPS.get(tries.saturating_sub(1) as usize) {
            Some(minutes) => *minutes,
            None => return -1,
        },
    };
    if f64::from(wait) < left {
        wait
    } else {
        -1
    }
}

/// Whether one more mail fits in today's number. What someone waits for in front of the screen (rank 0) may use all of
/// it, a notice (1) leaves a tenth, and a summary (2) leaves a third.
#[no_mangle]
pub extern "C" fn mail_fits(rank: u32, sent: u32, most: u32) -> u32 {
    let share = match rank {
        0 => most,
        1 => most - most / 10,
        _ => most - most / 3,
    };
    u32::from(sent < share)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::text::tests::{answer, put, put_raw};

    const BASE: [(u8, &str); 3] = [(b'b', "ตั้งวง"), (b't', "คำขอลา"), (b'w', "คุณเปิดรับเรื่องลางาน")];

    fn both(more: &[(u8, &str)]) -> (String, String) {
        put(&[&BASE, more].concat());
        (answer(mail_html()), answer(mail_text()))
    }

    #[test]
    fn a_whole_mail() {
        let (html, text) = both(&[
            (b'h', "บ้านเรา"),
            (b'p', "รออนุมัติ"),
            (b'l', "บรรทัดแรก\nบรรทัดสอง"),
            (b'f', "วันที่"),
            (b'v', "4 ม.ค. 2570"),
            (b'f', "ไม่มีค่า"),
            (b'a', "เปิดดู"),
            (b'u', "https://example.test/h/abc?leave=1&x=2"),
            (b'n', "หมายเหตุ"),
            (b's', "https://example.test/?mail=1"),
            (b'S', "ตั้งค่า"),
            (b'x', "https://example.test/off"),
            (b'X', "หยุดส่ง"),
        ]);
        assert!(html.starts_with("<!doctype html>") && html.ends_with("</body></html>"));
        assert!(html.contains("บรรทัดแรก<br>บรรทัดสอง"));
        assert!(html.contains("href=\"https://example.test/h/abc?leave=1&amp;x=2\""));
        assert!(html.contains("4 ม.ค. 2570") && !html.contains("ไม่มีค่า"));
        assert_eq!(
            html.matches("<table").count(),
            html.matches("</table>").count()
        );
        assert_eq!(html.matches("<td").count(), html.matches("</td>").count());
        assert_eq!(html.matches("<tr").count(), html.matches("</tr>").count());
        assert_eq!(
            text,
            "ตั้งวง · บ้านเรา\n\nคำขอลา\n\nบรรทัดแรก\nบรรทัดสอง\n\nวันที่: 4 ม.ค. 2570\n\nเปิดดู:\n\
             https://example.test/h/abc?leave=1&x=2\n\nหมายเหตุ\n\n-- \nคุณเปิดรับเรื่องลางาน\n\
             ตั้งค่า: https://example.test/?mail=1\nหยุดส่ง: https://example.test/off\n"
        );
    }

    #[test]
    fn a_code_stands_alone() {
        let (html, text) = both(&[(b'c', "123456")]);
        assert!(html.contains(">123456</p>") && !html.contains("<a "));
        assert!(text.contains("\n123456\n"));
    }

    #[test]
    fn typed_text_is_never_markup_or_a_link() {
        let typed = "<img src=x onerror=\"a('b')\"> evil.example a@evil.example http://1.2.3.4/x 1.5 วัน ม.ค. a.";
        let (html, text) = both(&[(b'l', typed), (b'f', typed), (b'v', typed)]);
        assert!(
            !html.contains("<img")
                && html.contains("&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;")
        );
        for body in [&html, &text] {
            assert!(!body.contains("evil.example") && body.contains("evil.\u{200b}example"));
            assert!(!body.contains("a@evil") && !body.contains("http://1"));
            assert!(body.contains("1.5 วัน"));
        }
    }

    #[test]
    fn only_addresses_of_the_site() {
        for bad in [
            "javascript:alert(1)",
            "//evil.example",
            "http://evil.example",
            "https://a b",
            "https://a\nb",
        ] {
            for tag in *b"usx" {
                put(&[&BASE[..], &[(tag, bad)]].concat());
                assert_eq!(mail_html(), -1, "{bad}");
                assert_eq!(mail_text(), -1, "{bad}");
            }
        }
        both(&[(b'u', "http://127.0.0.1:8787/h/a"), (b'a', "x")]);
    }

    #[test]
    fn a_mail_needs_its_parts() {
        for missing in 0..BASE.len() {
            let mut parts = BASE.to_vec();
            parts.remove(missing);
            put(&parts);
            assert_eq!(mail_html(), -1);
            assert_eq!(mail_text(), -1);
        }
        put_raw(b"t");
        assert_eq!(mail_html(), -1);
    }

    #[test]
    fn tries_again_for_as_long_as_it_matters() {
        let day = 1440.;
        assert_eq!(
            [1, 2, 3, 4, 5, 6, 7].map(|n| mail_retry(0, n, day)),
            [1, 5, 30, 120, 360, 720, -1]
        );
        assert_eq!(mail_retry(0, 0, day), 1);
        assert_eq!(mail_retry(0, 3, 30.), -1);
        assert_eq!(mail_retry(0, 3, 30.5), 30);
        for kind in [1, 2] {
            assert_eq!(mail_retry(kind, 99, day), 60);
            assert_eq!(mail_retry(kind, 1, 60.), -1);
        }
        assert_eq!(mail_retry(0, 1, f64::NAN), -1);
    }

    #[test]
    fn a_days_number_is_shared_by_rank() {
        assert_eq!([0, 1, 2].map(|rank| mail_fits(rank, 199, 300)), [1, 1, 1]);
        assert_eq!([0, 1, 2].map(|rank| mail_fits(rank, 200, 300)), [1, 1, 0]);
        assert_eq!([0, 1, 2].map(|rank| mail_fits(rank, 270, 300)), [1, 0, 0]);
        assert_eq!([0, 1, 2].map(|rank| mail_fits(rank, 300, 300)), [0, 0, 0]);
        assert_eq!(mail_fits(0, 0, 0), 0);
    }
}
