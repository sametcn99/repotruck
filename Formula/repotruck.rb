class Repotruck < Formula
  desc "Organize and sync GitHub repositories and Gists"
  homepage "https://sametcn99.github.io/repotruck/"
  version "1.0.10"
  license "MIT"

  depends_on :macos
  depends_on "git"

  on_intel do
    url "https://github.com/sametcn99/repotruck/releases/download/v1.0.10/repotruck-1.0.10-macos-x64.tar.gz"
    sha256 "78ea9b39eda725e0199f1a82385356c57b35d46273c4e28174ef8c9842e8778e"
  end

  on_arm do
    url "https://github.com/sametcn99/repotruck/releases/download/v1.0.10/repotruck-1.0.10-macos-arm64.tar.gz"
    sha256 "e2718526135486a74f501b852b3470b7ecc59da056400df7aa29f61b614f548a"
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
