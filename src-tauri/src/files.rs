use encoding_rs::{Encoding, GB18030, UTF_16BE, UTF_16LE, UTF_8};
use serde::{Deserialize, Serialize};
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
};

pub type Result<T> = std::result::Result<T, String>;
pub fn error(e: impl std::fmt::Display) -> String {
    e.to_string()
}
pub fn canonical(path: impl AsRef<Path>) -> Result<PathBuf> {
    dunce::canonicalize(path).map_err(error)
}
pub fn markdown(path: &Path) -> bool {
    path.extension().and_then(|x| x.to_str()).is_some_and(|x| {
        ["md", "markdown"]
            .iter()
            .any(|ext| x.eq_ignore_ascii_case(ext))
    })
}

#[derive(Default, Serialize, Deserialize)]
pub struct Grants {
    pub roots: Vec<PathBuf>,
    pub files: Vec<PathBuf>,
}
impl Grants {
    pub fn permits(&self, path: &Path) -> bool {
        self.files.iter().any(|file| file == path)
            || self.roots.iter().any(|root| path.starts_with(root))
    }
    pub fn check(&self, path: impl AsRef<Path>) -> Result<PathBuf> {
        let path = canonical(path)?;
        if self.permits(&path) {
            Ok(path)
        } else {
            Err("not-authorized".into())
        }
    }
    pub fn target(&self, path: &Path) -> Result<PathBuf> {
        if path.symlink_metadata().is_ok() {
            return Err("already-exists".into());
        }
        let name = path.file_name().ok_or("invalid-path")?;
        #[cfg(windows)]
        if name.to_string_lossy().contains([':', '\\', '/'])
            || name.to_string_lossy().ends_with(['.', ' '])
        {
            return Err("invalid-name".into());
        }
        let parent = self.check(path.parent().ok_or("invalid-path")?)?;
        if !parent.is_dir() {
            return Err("invalid-directory".into());
        }
        Ok(parent.join(name))
    }
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Document {
    pub path: PathBuf,
    pub title: String,
    pub text: String,
    pub encoding: String,
    pub revision: String,
}
fn revision(bytes: &[u8]) -> String {
    use std::hash::{Hash, Hasher};
    let mut hash = std::collections::hash_map::DefaultHasher::new();
    bytes.hash(&mut hash);
    format!("{:016x}", hash.finish())
}
fn decode(bytes: &[u8], choice: Option<&str>) -> Result<(String, &'static Encoding, usize)> {
    let bom = Encoding::for_bom(bytes);
    let (encoding, prefix) = match choice {
        Some(label) => {
            let encoding = Encoding::for_label(label.as_bytes()).ok_or("unsupported-encoding")?;
            (
                encoding,
                bom.filter(|(other, _)| *other == encoding)
                    .map_or(0, |(_, len)| len),
            )
        }
        None => match bom {
            Some(pair) => pair,
            None if std::str::from_utf8(bytes).is_ok() && !bytes.contains(&0) => (UTF_8, 0),
            None => return Err("choose-encoding".into()),
        },
    };
    let text = encoding
        .decode_without_bom_handling_and_without_replacement(&bytes[prefix..])
        .ok_or("invalid-encoding")?;
    Ok((text.into_owned(), encoding, prefix))
}
pub fn read(path: PathBuf, choice: Option<&str>) -> Result<Document> {
    if !markdown(&path) || !path.is_file() {
        return Err("not-markdown".into());
    }
    let bytes = fs::read(&path).map_err(error)?;
    let (text, encoding, _) = decode(&bytes, choice)?;
    Ok(Document {
        title: path
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .into(),
        text,
        encoding: encoding.name().into(),
        revision: revision(&bytes),
        path,
    })
}

pub fn write_atomic(
    path: &Path,
    bytes: &[u8],
    before_replace: impl FnOnce() -> Result<()>,
) -> Result<()> {
    let mut temp =
        tempfile::NamedTempFile::new_in(path.parent().ok_or("invalid-path")?).map_err(error)?;
    if let Ok(metadata) = fs::metadata(path) {
        temp.as_file()
            .set_permissions(metadata.permissions())
            .map_err(error)?;
    }
    temp.write_all(bytes).map_err(error)?;
    temp.as_file().sync_all().map_err(error)?;
    before_replace()?;
    temp.persist(path).map_err(error)?;
    Ok(())
}
pub fn save(path: PathBuf, text: &str, expected: &str, choice: &str) -> Result<Document> {
    if !markdown(&path) || !path.is_file() {
        return Err("not-markdown".into());
    }
    let original = fs::read(&path).map_err(error)?;
    if revision(&original) != expected {
        return Err("disk-conflict".into());
    }
    let (original_text, enc, prefix) = decode(&original, Some(choice))?;
    if text != original_text {
        let mut bytes = original[..prefix].to_vec();
        if enc == UTF_16LE || enc == UTF_16BE {
            for unit in text.encode_utf16() {
                bytes.extend(if enc == UTF_16LE {
                    unit.to_le_bytes()
                } else {
                    unit.to_be_bytes()
                });
            }
        } else {
            let (encoded, _, failed) = enc.encode(text);
            if failed {
                return Err("cannot-encode".into());
            }
            bytes.extend_from_slice(&encoded);
        }
        write_atomic(&path, &bytes, || {
            if fs::read(&path).map_err(error)? != original {
                return Err("disk-conflict".into());
            }
            Ok(())
        })?;
    }
    read(path, Some(choice))
}

pub fn read_json<T: serde::de::DeserializeOwned + Default>(path: &Path) -> T {
    fs::read(path)
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default()
}
pub fn write_json(path: &Path, value: &impl Serialize) -> Result<()> {
    write_atomic(
        path,
        &serde_json::to_vec_pretty(value).map_err(error)?,
        || Ok(()),
    )
}
pub fn search_text(bytes: &[u8]) -> Option<String> {
    decode(bytes, None)
        .or_else(|_| decode(bytes, Some(GB18030.name())))
        .ok()
        .map(|x| x.0)
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub path: PathBuf,
    pub title: String,
    pub directory: bool,
    pub modified: u64,
}
pub fn list(path: &Path, ignored: &[String]) -> Result<Vec<Entry>> {
    let mut items = Vec::new();
    for item in fs::read_dir(path).map_err(error)?.flatten() {
        let Ok(kind) = item.file_type() else { continue };
        let name = item.file_name().to_string_lossy().into_owned();
        if ignored.iter().any(|x| x.eq_ignore_ascii_case(&name))
            || (!kind.is_dir() && (!kind.is_file() || !markdown(&item.path())))
        {
            continue;
        }
        items.push(Entry {
            title: name,
            path: item.path(),
            directory: kind.is_dir(),
            modified: item
                .metadata()
                .and_then(|m| m.modified())
                .ok()
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map_or(0, |d| d.as_secs()),
        });
    }
    Ok(items)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn preserves_bom_encoding_and_line_endings_and_detects_conflict() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("中文.md");
        let original = b"\xff\xfeA\0\r\0\n\0";
        fs::write(&path, original).unwrap();
        let doc = read(path.clone(), None).unwrap();
        assert_eq!(doc.text, "A\r\n");
        save(path.clone(), "B\r\n", &doc.revision, &doc.encoding).unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"\xff\xfeB\0\r\0\n\0");
        assert!(save(path, "C", &doc.revision, &doc.encoding).is_err());
    }
    #[test]
    fn grants_are_component_scoped() {
        let dir = tempfile::tempdir().unwrap();
        let inside = dir.path().join("notes");
        let outside = dir.path().join("notes-private");
        fs::create_dir(&inside).unwrap();
        fs::create_dir(&outside).unwrap();
        let grants = Grants {
            roots: vec![canonical(&inside).unwrap()],
            files: vec![],
        };
        assert!(grants.check(inside).is_ok());
        assert!(grants.check(outside).is_err());
    }
}
