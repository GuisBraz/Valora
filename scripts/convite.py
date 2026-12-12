"""Gera um código de convite do Valora e o link para mandar à pessoa.

Uso:  python scripts/convite.py

Depois, no Supabase (Edge Functions → Secrets), acrescente o código ao segredo VALORA_CONVITES
(vários códigos separados por vírgula). Para tirar o acesso de alguém, apague o código dela.
"""
import secrets

LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'  # sem 0/O e 1/I para não confundir
codigo = '-'.join(''.join(secrets.choice(LETRAS) for _ in range(4)) for _ in range(3))
print(f'Código:  {codigo}')
print(f'Link:    https://valora-gb.web.app/?convite={codigo}')
print('Agora acrescente o código em VALORA_CONVITES nos segredos do Supabase.')
