# PyInstaller: python -m PyInstaller valora.spec  ->  dist/Valora.exe
a = Analysis(['valora.py'], datas=[('valora.ico', '.')], hiddenimports=['webview.platforms.edgechromium', 'clr_loader'])
pyz = PYZ(a.pure)
exe = EXE(pyz, a.scripts, a.binaries, a.datas, name='Valora', icon='valora.ico', version='versao_win.txt', console=False, upx=False)
