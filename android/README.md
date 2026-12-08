# Valora para Android

Trusted Web Activity: o próprio site em tela cheia, sem barra de endereço, usando o Chrome do celular.

- Gerar: `gradlew assembleRelease`. O APK sai em `app/build/outputs/apk/release/`.
- A assinatura usa `keystore.properties` e `valora-release.jks`, que ficam **fora do repositório**. Sem eles não dá para publicar atualizações do mesmo app.
- O site publica `/.well-known/assetlinks.json` com a impressão SHA-256 da chave. É isso que tira a barra de endereço.
- No Windows, o Gradle precisa de `JAVA_TOOL_OPTIONS=-Djdk.net.unixdomain.tmpdir=C:\tmpj`.
