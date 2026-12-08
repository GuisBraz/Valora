# Valora para PC

Abre o Valora (o mesmo site) numa janela própria, com pywebview. O visual e as funções são os mesmos do site, e as atualizações chegam sozinhas.

- Rodar: `python valora.py` (precisa de `python -m pip install pywebview`).
- Gerar o executável: `python -m PyInstaller --noconfirm valora.spec`. O arquivo sai em `dist/Valora.exe`.
- O login e os dados (cifrados) ficam em `%APPDATA%\Valora`.
