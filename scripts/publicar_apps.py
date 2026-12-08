"""Gera os apps (opcional) e prepara web/downloads/ para o deploy.

    python scripts/publicar_apps.py --gerar      # gera Valora.exe e Valora.apk e prepara os downloads
    python scripts/publicar_apps.py              # só copia os que já foram gerados

Depois: firebase deploy --only hosting. Os apps instalados veem a versão nova em downloads/versao.json:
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

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DESTINO = os.path.join(RAIZ, 'web', 'downloads')
EXE = os.path.join(RAIZ, 'desktop', 'dist', 'Valora.exe')
APK = os.path.join(RAIZ, 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk')


def ler(caminho, padrao):
    with open(os.path.join(RAIZ, caminho), encoding='utf-8') as f:
        return re.search(padrao, f.read()).group(1)


def gerar():
    subprocess.run([sys.executable, '-m', 'PyInstaller', '--noconfirm', 'valora.spec'], cwd=os.path.join(RAIZ, 'desktop'), check=True)
    env = dict(os.environ)
    env.setdefault('ANDROID_HOME', 'C:/Android/Sdk')
    os.makedirs('C:/tmpj', exist_ok=True)
    env['JAVA_TOOL_OPTIONS'] = '-Djdk.net.unixdomain.tmpdir=C:/tmpj'   # Gradle no Windows (barra normal: o Java lê "\t" como tab)
    subprocess.run([os.path.join(RAIZ, 'android', 'gradlew.bat'), 'assembleRelease', '--no-daemon', '-q'], cwd=os.path.join(RAIZ, 'android'), env=env, check=True)


def item(origem, nome, versao):
    destino = os.path.join(DESTINO, nome)
    shutil.copyfile(origem, destino)
    with open(destino, 'rb') as f:
        sha = hashlib.sha256(f.read()).hexdigest()
    return {'versao': versao, 'arquivo': 'downloads/' + nome, 'tamanho': os.path.getsize(destino), 'sha256': sha,
            'publicadoEm': datetime.datetime.now().astimezone().isoformat(timespec='seconds')}


def main():
    if '--gerar' in sys.argv:
        gerar()
    os.makedirs(DESTINO, exist_ok=True)
    info = {}
    if os.path.exists(EXE):
        info['pc'] = item(EXE, 'Valora.exe', ler('desktop/valora.py', r"VERSAO = '([\d.]+)'"))
    if os.path.exists(APK):
        info['android'] = item(APK, 'Valora.apk', ler('android/app/build.gradle', r"versionName '([\d.]+)'"))
    with open(os.path.join(DESTINO, 'versao.json'), 'w', encoding='utf-8') as f:
        json.dump(info, f, ensure_ascii=False, indent=2)
    for k, v in info.items():
        print(f"{k}: {v['versao']} · {v['tamanho'] / 1048576:.1f} MB · {v['sha256'][:12]}…")


if __name__ == '__main__':
    main()
