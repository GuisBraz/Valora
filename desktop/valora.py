"""Valora para PC: abre o Valora (o mesmo site) numa janela própria.

É o mesmo app do site, com o mesmo visual e as mesmas funções; as atualizações do site chegam aqui sozinhas.
O login e os dados (cifrados) ficam guardados na pasta do usuário, em %APPDATA%/Valora.

Rodar:   python valora.py
Gerar:   python -m PyInstaller valora.spec   (sai em dist/Valora.exe)

Atualização: toda vez que abre, o .exe consulta downloads/versao.json no site. Se houver versão nova,
baixa, confere o SHA-256, troca o próprio arquivo e abre de novo (leva alguns segundos).
"""
import hashlib
import json
import os
import subprocess
import sys
import urllib.request

import webview

VERSAO = '1.2.0'   # versão do app de PC (o site tem a sua própria)
SITE = os.environ.get('VALORA_URL', 'https://valora-gb.web.app/')
URL = f"{SITE}?app=pc&v={VERSAO}"
ARQ_VERSAO = SITE + 'downloads/versao.json'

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


def numero(v):
    return tuple(int(x) for x in str(v).split('.') if x.isdigit())


def atualizar_se_preciso():
    """Se o site tiver um Valora.exe mais novo, troca este e abre o novo. Devolve True se vai reiniciar."""
    if not getattr(sys, 'frozen', False) or '--sem-atualizar' in sys.argv:
        return False   # rodando pelo Python (desenvolvimento): não se atualiza
    try:
        with urllib.request.urlopen(ARQ_VERSAO + '?t=' + str(os.getpid()), timeout=5) as r:
            info = json.load(r).get('pc') or {}
        if numero(info.get('versao', '0')) <= numero(VERSAO):
            return False
        atual = os.path.abspath(sys.executable)
        pasta = os.path.dirname(atual)
        novo = os.path.join(pasta, 'Valora.novo')
        antigo = os.path.join(pasta, 'Valora.antigo')
        h = hashlib.sha256()
        link = info['arquivo'] if info['arquivo'].startswith('http') else SITE + info['arquivo']
        with urllib.request.urlopen(link, timeout=180) as r, open(novo, 'wb') as f:
            while bloco := r.read(1 << 16):
                h.update(bloco)
                f.write(bloco)
        if h.hexdigest().lower() != str(info.get('sha256', '')).lower():
            os.remove(novo)
            return False
        # O Windows deixa renomear o .exe em uso: o atual vira "Valora.antigo" (apagado na próxima abertura)
        # e o baixado assume o nome. Depois abre a versão nova normalmente.
        if os.path.exists(antigo):
            os.remove(antigo)
        os.replace(atual, antigo)
        os.replace(novo, atual)
        # PYINSTALLER_RESET_ENVIRONMENT: o novo processo começa do zero, sem herdar a pasta temporária deste.
        subprocess.Popen([atual], env={**os.environ, 'PYINSTALLER_RESET_ENVIRONMENT': '1'}, close_fds=True)
        return True
    except Exception:
        return False   # sem internet, pasta sem permissão ou qualquer falha: abre a versão atual


def limpar_versao_antiga():
    if getattr(sys, 'frozen', False):
        antigo = os.path.join(os.path.dirname(os.path.abspath(sys.executable)), 'Valora.antigo')
        try:
            if os.path.exists(antigo):
                os.remove(antigo)
        except OSError:
            pass   # o processo antigo ainda está fechando; apaga na próxima vez


def main():
    limpar_versao_antiga()
    if atualizar_se_preciso():
        return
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
