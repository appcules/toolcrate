#!/bin/bash
# ToolCrate Android build (arm64 debug APK). Assumes android-spike.sh setup is done
# and the local proxy relay is running on 127.0.0.1:18080.
export HOME=/home/hatch
export JAVA_HOME=~/jdks/jdk17
export ANDROID_HOME=~/android-sdk
export NDK_HOME=$ANDROID_HOME/ndk/27.0.12077973
export ANDROID_NDK_HOME=$NDK_HOME
export JAVA_TOOL_OPTIONS="-Djava.net.preferIPv4Stack=true -Dhttp.proxyHost=127.0.0.1 -Dhttp.proxyPort=18080 -Dhttps.proxyHost=127.0.0.1 -Dhttps.proxyPort=18080 -Dhttp.nonProxyHosts=localhost -Dhttps.nonProxyHosts=localhost"
export PATH=$JAVA_HOME/bin:~/.cargo/bin:$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$PATH
# Refresh the egress CA in the JDK trust store (it rotates on VM replacement).
~/jdks/jdk17/bin/keytool -delete -alias hatch-egress -keystore ~/jdks/jdk17/lib/security/cacerts -storepass changeit 2>/dev/null
~/jdks/jdk17/bin/keytool -importcert -noprompt -trustcacerts -alias hatch-egress -file /usr/local/share/ca-certificates/hatch-egress-ca.crt -keystore ~/jdks/jdk17/lib/security/cacerts -storepass changeit 2>/dev/null
cd ~/workspace/toolcrate/src-tauri && cargo check 2>&1 | tail -2
cd ~/workspace/toolcrate && npx tauri android build --debug --apk --target aarch64
echo "EXIT=$?"
find src-tauri/gen/android -name "*.apk" -exec ls -la {} \;
echo "ANDROID BUILD DONE"
