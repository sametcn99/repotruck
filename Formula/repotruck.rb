class Repotruck < Formula
  desc "Organize and sync GitHub repositories and Gists"
  homepage "https://sametcn99.github.io/repotruck/"
  version "1.1.0"
  license "MIT"

  depends_on :macos
  depends_on "git"

  on_intel do
    url "https://github.com/sametcn99/repotruck/releases/download/v1.1.0/repotruck-1.1.0-macos-x64.tar.gz"
    sha256 "ee67910ac67a36bbeb43f32f0cc67deab01bf626d49a04e192d3d9e41a52e1f8"
  end

  on_arm do
    url "https://github.com/sametcn99/repotruck/releases/download/v1.1.0/repotruck-1.1.0-macos-arm64.tar.gz"
    sha256 "208a4e5cf04b206600c37d7db10369059aa5a7504a44accbc4101cc75e5a163d"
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
