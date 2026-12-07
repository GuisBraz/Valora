"""Referência em Python (só biblioteca padrão) da derivação da senha de login do Valora.

Serve para garantir que o futuro app em Python chega exatamente ao mesmo valor que o site.
Uso: python tests/referencia_python.py  -> imprime o vetor de teste.
"""
import base64
import hashlib
import hmac


def hkdf_sha256(chave: bytes, info: bytes, tamanho: int = 32) -> bytes:
    # RFC 5869 com sal vazio (equivale a 32 bytes zero)
    prk = hmac.new(b"\x00" * 32, chave, hashlib.sha256).digest()
    saida, bloco, i = b"", b"", 1
    while len(saida) < tamanho:
        bloco = hmac.new(prk, bloco + info + bytes([i]), hashlib.sha256).digest()
        saida += bloco
        i += 1
    return saida[:tamanho]


def senha_login(email: str, senha: str, iteracoes: int = 600_000) -> str:
    import unicodedata
    sal = ("valora:v1:" + email.strip().lower()).encode()
    mestra = hashlib.pbkdf2_hmac("sha256", unicodedata.normalize("NFC", senha).encode(), sal, iteracoes, 32)
    auth = hkdf_sha256(mestra, b"valora:auth")
    return base64.urlsafe_b64encode(auth).rstrip(b"=").decode()


if __name__ == "__main__":
    print(senha_login("teste@valora.app", "correto cavalo bateria grampo", 1000))
