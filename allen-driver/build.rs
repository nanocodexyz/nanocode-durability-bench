use std::process::Command;
fn main() {
    let dir = std::env::var("CARGO_MANIFEST_DIR").unwrap();
    let repo = format!("{dir}/../.src/allen");
    println!("cargo:rerun-if-changed={repo}/.git/HEAD");
    println!("cargo:rerun-if-env-changed=ALLEN_COMMIT");
    let commit = std::env::var("ALLEN_COMMIT").ok().filter(|c| !c.is_empty()).unwrap_or_else(|| {
        Command::new("git")
            .args(["-C", &repo, "rev-parse", "HEAD"])
            .output()
            .ok()
            .filter(|o| o.status.success())
            .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_owned())
            .unwrap_or_else(|| "unknown".to_owned())
    });
    println!("cargo:rustc-env=ALLEN_COMMIT={commit}");
}
