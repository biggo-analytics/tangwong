//! Extract only a safe document identifier from a bounded canonical URL path.
//! The browser owns origins, credentials, sheet selection, permission and iframe creation.

fn valid(id: &[u8]) -> bool {
    id.iter()
        .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-'))
}

fn locate(path: &[u8], miro: bool) -> Option<(u32, usize, usize)> {
    if path.len() > 256 {
        return None;
    }
    let mut parts = path.strip_prefix(b"/")?.split(|b| *b == b'/');
    let (kind, id) = if miro {
        if parts.next()? != b"app" || !matches!(parts.next()?, b"board" | b"live-embed") {
            return None;
        }
        let id = parts.next()?;
        let raw = id
            .strip_suffix(b"==")
            .or_else(|| id.strip_suffix(b"="))
            .unwrap_or(id);
        if !(6..=128).contains(&raw.len())
            || !valid(raw)
            || !matches!(parts.next(), None | Some(b""))
        {
            return None;
        }
        (4, id)
    } else {
        let kind = match parts.next()? {
            b"document" => 1,
            b"spreadsheets" => 2,
            b"presentation" => 3,
            _ => return None,
        };
        match parts.next()? {
            b"d" => {}
            b"u" => {
                let account = parts.next()?;
                if account.is_empty()
                    || !account.iter().all(u8::is_ascii_digit)
                    || parts.next()? != b"d"
                {
                    return None;
                }
            }
            _ => return None,
        }
        let id = parts.next()?;
        if !(10..=180).contains(&id.len())
            || !valid(id)
            || !matches!(
                parts.next(),
                None | Some(b"" | b"edit" | b"preview" | b"view" | b"embed")
            )
        {
            return None;
        }
        (kind, id)
    };
    if parts.next().is_some() {
        return None;
    }
    let start = id.as_ptr() as usize - path.as_ptr() as usize;
    Some((kind, start, id.len()))
}

/// Zero rejects the path. Upper bytes give provider and start, low byte is identifier length.
#[no_mangle]
pub extern "C" fn world_document_path(len: usize, miro: u32) -> u32 {
    if len > 256 || miro > 1 {
        return 0;
    }
    crate::with_buffer(|b| {
        let found = locate(&b[..len], miro == 1);
        b[..len].fill(0);
        found.map_or(0, |(k, start, n)| {
            (k << 16) | ((start as u32) << 8) | n as u32
        })
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn identifiers_only() {
        for (url, miro, expected) in [
            ("/presentation/u/23/d/abcdef1234/edit", false, "abcdef1234"),
            ("/document/d/a_b-c12345/", false, "a_b-c12345"),
            ("/app/board/a_b-c12345==/", true, "a_b-c12345=="),
        ] {
            let (_, start, n) = locate(url.as_bytes(), miro).unwrap();
            assert_eq!(&url[start..start + n], expected);
        }
        for path in [
            "/document/d/abcdef1234/%23",
            "/app/board/abcdef======",
            "/document/d/a%2Fbabcdefgh",
            "/app/board/abcde//",
            "/document/u//d/abcdefghij",
            "/document/d/abcdef1234/edit/next",
        ] {
            assert!(
                locate(path.as_bytes(), true).is_none() && locate(path.as_bytes(), false).is_none()
            );
        }
        assert_eq!(world_document_path(257, 0), 0);
    }
}
