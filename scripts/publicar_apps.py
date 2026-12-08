"""Gera os apps (opcional), publica os instaladores e atualiza web/downloads/versao.json.

    python scripts/publicar_apps.py --gerar      # gera Valora.exe e Valora.apk e publica
    python scripts/publicar_apps.py              # publica os que já foram gerados

Onde fica cada coisa:
  - Os instaladores vão para o branch "downloads" deste repositório (o Firebase gratuito não aceita .exe)
    e são baixados por raw.githubusercontent.com.
  - web/downloads/versao.json diz a versão, o link e o SHA-256 de cada um. Ele vai no deploy do site
    (firebase deploy --only hosting) e é o que os apps instalados consultam:
    o PC se atualiza sozinho ao abrir; o Android mostra o aviso "Nova versão do app".

Para lançar uma versão nova: suba VERSAO em desktop/valora.py e/ou versionCode + versionName em
android/app/build.gradle (e o v= da URL em android/app/src/main/res/values/strings.xml).
"""
import datetime
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DESTINO = os.path.join(RAIZ, 'web', 'downloads')
EXE = os.path.join(RAIZ, 'desktop', 'dist', 'Valora.exe')
APK = os.path.join(RAIZ, 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk')
BRANCH = 'downloads'
RAW = 'https://raw.githubusercontent.com/GuisBraz/Valora/' + BRANCH + '/'


def ler(caminho, padrao):
    with open(os.path.join(RAIZ, caminho), encoding='utf-8') as f:
        return re.search(padrao, f.read()).group(1)


def git(*args, cwd=RAIZ, check=True):
    return subprocess.run(['git', *args], cwd=cwd, check=check, capture_output=True, text=True)


def gerar():
    subprocess.run([sys.executable, '-m', 'PyInstaller', '--noconfirm', 'valora.spec'], cwd=os.path.join(RAIZ, 'desktop'), check=True)
    env = dict(os.environ)
    env.setdefault('ANDROID_HOME', 'C:/Android/Sdk')
    os.makedirs('C:/tmpj', exist_ok=True)
    env['JAVA_TOOL_OPTIONS'] = '-Djdk.net.unixdomain.tmpdir=C:/tmpj'   # Gradle no Windows (barra normal: o Java lê "\t" como tab)
    subprocess.run([os.path.join(RAIZ, 'android', 'gradlew.bat'), 'assembleRelease', '--no-daemon', '-q'], cwd=os.path.join(RAIZ, 'android'), env=env, check=True)


def sha256(caminho):
    h = hashlib.sha256()
    with open(caminho, 'rb') as f:
        for bloco in iter(lambda: f.read(1 << 16), b''):
            h.update(bloco)
    return h.hexdigest()


def publicar_no_branch(arquivos):
    """Copia os instaladores (nome com a versão) para o branch "downloads" e envia ao GitHub."""
    pasta = os.path.join(tempfile.gettempdir(), 'valora-downloads')
    shutil.rmtree(pasta, ignore_errors=True)
    git('worktree', 'prune')
    existe = git('ls-remote', '--heads', 'origin', BRANCH).stdout.strip()
    if existe:
        git('fetch', 'origin', BRANCH)
        git('worktree', 'add', '-f', '-B', BRANCH, pasta, 'origin/' + BRANCH)
    else:
        git('worktree', 'add', '-f', '--orphan', '-b', BRANCH, pasta)
    try:
        for nome in os.listdir(pasta):            # tira as versões antigas (continuam no histórico)
            if nome.endswith(('.exe', '.apk')) and nome not in arquivos:
                os.remove(os.path.join(pasta, nome))
        for nome, origem in arquivos.items():
            shutil.copyfile(origem, os.path.join(pasta, nome))
        with open(os.path.join(pasta, 'README.md'), 'w', encoding='utf-8') as f:
            f.write('# Instaladores do Valora\n\nBaixe pela página https://valora-gb.web.app/baixar/ . '
                    'Este branch só guarda os arquivos (gerados por scripts/publicar_apps.py no branch main).\n')
        git('add', '-A', cwd=pasta)
        if git('diff', '--cached', '--quiet', cwd=pasta, check=False).returncode:
            git('commit', '-m', 'Instaladores: ' + ', '.join(sorted(arquivos)), cwd=pasta)
            git('push', 'origin', BRANCH, cwd=pasta)
    finally:
        git('worktree', 'remove', '--force', pasta, check=False)


def main():
    if '--gerar' in sys.argv:
        gerar()
    os.makedirs(DESTINO, exist_ok=True)
    agora = datetime.datetime.now().astimezone().isoformat(timespec='seconds')
    info, arquivos = {}, {}
    if os.path.exists(EXE):
        v = ler('desktop/valora.py', r"VERSAO = '([\d.]+)'")
        nome = f'Valora-{v}.exe'
        arquivos[nome] = EXE
        info['pc'] = {'versao': v, 'arquivo': RAW + nome, 'tamanho': os.path.getsize(EXE), 'sha256': sha256(EXE), 'publicadoEm': agora}
    if os.path.exists(APK):
        v = ler('android/app/build.gradle', r"versionName '([\d.]+)'")
        nome = f'Valora-{v}.apk'
        arquivos[nome] = APK
        info['android'] = {'versao': v, 'arquivo': RAW + nome, 'tamanho': os.path.getsize(APK), 'sha256': sha256(APK), 'publicadoEm': agora}
    publicar_no_branch(arquivos)
    # Mantém as datas de quem não mudou de versão.
    try:
        with open(os.path.join(DESTINO, 'versao.json'), encoding='utf-8') as f:
            antes = json.load(f)
        for k, v in info.items():
            if antes.get(k, {}).get('sha256') == v['sha256']:
                v['publicadoEm'] = antes[k].get('publicadoEm', agora)
    except (OSError, ValueError):
        pass
    with open(os.path.join(DESTINO, 'versao.json'), 'w', encoding='utf-8') as f:
        json.dump(info, f, ensure_ascii=False, indent=2)
    for k, v in info.items():
        print(f"{k}: {v['versao']} · {v['tamanho'] / 1048576:.1f} MB · {v['arquivo']}")
    print('Agora: firebase deploy --only hosting')


if __name__ == '__main__':
    main()
