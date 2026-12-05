class Repotruck < Formula
  desc "Organize and sync GitHub repositories and Gists"
  homepage "https://sametcn99.github.io/repotruck/"
  version "1.0.11"
  license "MIT"

  depends_on :macos
  depends_on "git"

  on_intel do
    url "https://github.com/sametcn99/repotruck/releases/download/v1.0.11/repotruck-1.0.11-macos-x64.tar.gz"
    sha256 "620b6c246b4e15a88189ea8cd24a5fb91eee194fe40827391b057409adfdcdf5"
  end

  on_arm do
    url "https://github.com/sametcn99/repotruck/releases/download/v1.0.11/repotruck-1.0.11-macos-arm64.tar.gz"
    sha256 "c47d9060d0828de682bd3d7a6e2265904afa028da9a875975456a4af5d077524"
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
