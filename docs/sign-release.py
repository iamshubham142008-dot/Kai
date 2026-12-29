"""Generate Ed25519 release signing keys & sign Kai update releases (SHA256SUMS.sig).

Usage:
  python sign-release.py keygen --dir %LOCALAPPDATA%\\Kai\\signing
  python sign-release.py sign --sums Releases/2.0.0-preview.1/SHA256SUMS.txt --key <private.pem>
  python sign-release.py verify --sums Releases/2.0.0-preview.1/SHA256SUMS.txt --sig Releases/2.0.0-preview.1/SHA256SUMS.sig --pub <public.pem>

Note: Keep private.pem strictly offline and out of Git! For zero-SmartScreen EXE installers,
also pass a CA-issued EV/OV Authenticode certificate (.pfx) to build-installer.ps1 -CertPath.
"""

import argparse
import base64
from pathlib import Path

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey


def cmd_keygen(out_dir):
    folder = Path(out_dir)
    folder.mkdir(parents=True, exist_ok=True)
    priv = Ed25519PrivateKey.generate()
    pub = priv.public_key()
    priv_path = folder / "kai-release-private.pem"
    pub_path = folder / "kai-release-public.pem"
    priv_path.write_bytes(
        priv.private_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PrivateFormat.PKCS8,
            encryption_algorithm=serialization.NoEncryption(),
        )
    )
    pub_path.write_bytes(
        pub.public_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PublicFormat.SubjectPublicKeyInfo,
        )
    )
    print(f"Generated private key: {priv_path}")
    print(f"Generated public key : {pub_path}")


def cmd_sign(sums_path, priv_path):
    sums = Path(sums_path)
    priv = serialization.load_pem_private_key(Path(priv_path).read_bytes(), password=None)
    sig = priv.sign(sums.read_bytes())
    sig_path = sums.with_suffix(".sig")
    sig_path.write_text(base64.b64encode(sig).decode("ascii") + "\n", encoding="utf-8")
    print(f"Signed {sums} -> {sig_path}")


def cmd_verify(sums_path, sig_path, pub_path):
    pub = serialization.load_pem_public_key(Path(pub_path).read_bytes())
    sig = base64.b64decode(Path(sig_path).read_text(encoding="utf-8").strip())
    pub.verify(sig, Path(sums_path).read_bytes())
    print("OK: Ed25519 signature verified.")


def main():
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest="cmd", required=True)
    kg = sub.add_parser("keygen")
    kg.add_argument("--dir", required=True)
    sg = sub.add_parser("sign")
    sg.add_argument("--sums", required=True)
    sg.add_argument("--key", required=True)
    vf = sub.add_parser("verify")
    vf.add_argument("--sums", required=True)
    vf.add_argument("--sig", required=True)
    vf.add_argument("--pub", required=True)
    args = p.parse_args()
    if args.cmd == "keygen":
        cmd_keygen(args.dir)
    elif args.cmd == "sign":
        cmd_sign(args.sums, args.key)
    elif args.cmd == "verify":
        cmd_verify(args.sums, args.sig, args.pub)


if __name__ == "__main__":
    main()
