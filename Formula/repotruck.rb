class Repotruck < Formula
  desc "Organize and sync GitHub repositories and Gists"
  homepage "https://sametcn99.github.io/repotruck/"
  version "1.0.9"
  license "MIT"

  depends_on :macos
  depends_on "git"

  on_intel do
    url "https://github.com/sametcn99/repotruck/releases/download/v1.0.9/repotruck-1.0.9-macos-x64.tar.gz"
    sha256 "2af73417bbe8e8866f191a82b8853226a5a99a7f3a115a62bd70a01cc3af9d0b"
  end

  on_arm do
    url "https://github.com/sametcn99/repotruck/releases/download/v1.0.9/repotruck-1.0.9-macos-arm64.tar.gz"
    sha256 "c2010adfef842024d1ce840f30883e2c82b68c34a513eb43c36cfa6e9d8d0819"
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
