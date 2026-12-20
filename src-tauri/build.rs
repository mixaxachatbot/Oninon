fn main() {
    // The release workflow bumps package.json before building. Show the same version in the
    // Rust app (with a "-rust" suffix added in the app) so it is easy to tell the builds apart.
    println!("cargo:rerun-if-changed=../package.json");
    let version = std::fs::read_to_string("../package.json")
        .ok()
        .and_then(|text| version_from_package_json(&text))
        .unwrap_or_else(|| env!("CARGO_PKG_VERSION").to_string());
    println!("cargo:rustc-env=ONINON_VERSION={version}");
    tauri_build::build();
}

fn version_from_package_json(text: &str) -> Option<String> {
    let key = "\"version\"";
    let start = text.find(key)? + key.len();
    let rest = &text[start..];
    let colon = rest.find(':')?;
    let after = rest[colon + 1..].trim_start();
    let mut chars = after.strip_prefix('"')?.chars();
    let mut version = String::new();
    for ch in chars.by_ref() {
        if ch == '"' {
            return if version.is_empty() { None } else { Some(version) };
        }
        version.push(ch);
    }
    None
}
