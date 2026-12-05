class Repotruck < Formula
  desc "Organize and sync GitHub repositories and Gists"
  homepage "https://sametcn99.github.io/repotruck/"
  version "1.0.12"
  license "MIT"

  depends_on :macos
  depends_on "git"

  on_intel do
    url "https://github.com/sametcn99/repotruck/releases/download/v1.0.12/repotruck-1.0.12-macos-x64.tar.gz"
    sha256 "e32e4249e5a6a648805115a63f911c8da7b725670603ce91fa417688cf5a5426"
  end

  on_arm do
    url "https://github.com/sametcn99/repotruck/releases/download/v1.0.12/repotruck-1.0.12-macos-arm64.tar.gz"
    sha256 "62d679d16a2416a49f5e0298e53d85dbf09a92fc2c113912deeb638320e7c1e5"
  end

  def install
    libexec.install "repotruck", "assets", "LICENSE", "licenses"
    (libexec/"install-channel").write "homebrew\n"
    bin.install_symlink libexec/"repotruck"
  end

  test do
    assert_equal version.to_s, shell_output("#{bin}/repotruck --version").strip
  end
end
