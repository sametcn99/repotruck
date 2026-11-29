class Repotruck < Formula
  desc "Organize and sync GitHub repositories and Gists"
  homepage "https://sametcn99.github.io/repotruck/"
  version "1.0.8"
  license "MIT"

  depends_on :macos
  depends_on "git"

  on_intel do
    url "https://github.com/sametcn99/repotruck/releases/download/v1.0.8/repotruck-1.0.8-macos-x64.tar.gz"
    sha256 "f52273dd8eab08368d2aba04a3d36cdd5dd92113f190e36568b53f7bab9b20a1"
  end

  on_arm do
    url "https://github.com/sametcn99/repotruck/releases/download/v1.0.8/repotruck-1.0.8-macos-arm64.tar.gz"
    sha256 "4081f1aef9ebfd0b7a57c58bff1b75c797f96d7ed956e30abd2a3d924bf03472"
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
