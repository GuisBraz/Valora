"""Valora para PC: abre o Valora (o mesmo site) numa janela própria.

É o mesmo app do site, com o mesmo visual e as mesmas funções; as atualizações do site chegam aqui sozinhas.
O login e os dados (cifrados) ficam guardados na pasta do usuário, em %APPDATA%/Valora.

Rodar:   python valora.py
Gerar:   python -m PyInstaller valora.spec   (sai em dist/Valora.exe)
"""
import json
import os
import sys

import webview

URL = os.environ.get('VALORA_URL', 'https://valora-gb.web.app/')
PASTA = os.path.join(os.environ.get('APPDATA') or os.path.expanduser('~'), 'Valora')
ARQ_JANELA = os.path.join(PASTA, 'janela.json')
PADRAO = {'largura': 1280, 'altura': 820, 'x': None, 'y': None, 'maximizada': False}


def ler_janela():
    try:
        with open(ARQ_JANELA, encoding='utf-8') as f:
            return {**PADRAO, **json.load(f)}
    except (OSError, ValueError):
        return dict(PADRAO)


def gravar_janela(dados):
    try:
        os.makedirs(PASTA, exist_ok=True)
        with open(ARQ_JANELA, 'w', encoding='utf-8') as f:
            json.dump(dados, f)
    except OSError:
        pass


def caminho_recurso(nome):
    """Arquivo junto do .exe (PyInstaller) ou junto deste script."""
    base = getattr(sys, '_MEIPASS', os.path.dirname(os.path.abspath(__file__)))
    return os.path.join(base, nome)


def main():
    os.makedirs(PASTA, exist_ok=True)
    estado = ler_janela()

    webview.settings['ALLOW_DOWNLOADS'] = True                  # Excel das faturas e boletos
    webview.settings['OPEN_EXTERNAL_LINKS_IN_BROWSER'] = True   # portfólio, LinkedIn, Pluggy…
    webview.settings['OPEN_DEVTOOLS_IN_DEBUG'] = False

    janela = webview.create_window(
        'Valora', URL,
        width=max(480, int(estado['largura'])), height=max(560, int(estado['altura'])),
        x=estado['x'], y=estado['y'],
        min_size=(380, 560),
        background_color='#000a24',
        text_select=True,
        maximized=bool(estado['maximizada']),
    )

    def guardar_tamanho(*_):
        if estado.get('maximizada'):
            return
        estado.update(largura=janela.width, altura=janela.height, x=janela.x, y=janela.y)

    def ao_maximizar():
        estado['maximizada'] = True

    def ao_restaurar():
        estado['maximizada'] = False
        guardar_tamanho()

    def ao_fechar():
        guardar_tamanho()
        gravar_janela(estado)

    janela.events.resized += guardar_tamanho
    janela.events.moved += guardar_tamanho
    janela.events.maximized += ao_maximizar
    janela.events.restored += ao_restaurar
    janela.events.closing += ao_fechar

    webview.start(
        private_mode=False,                         # guarda login e dados entre aberturas
        storage_path=os.path.join(PASTA, 'navegador'),
        icon=caminho_recurso('valora.ico'),
        debug='--debug' in sys.argv,
    )


if __name__ == '__main__':
    main()
