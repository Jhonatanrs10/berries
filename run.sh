#!/bin/bash
sdk_version="58.0.0"
nodejs_version="nodejs-lts-jod" # version 22
#https://wiki.archlinux.org/title/Node.js

pause() {
	echo ""
	echo -n "Pressione ENTER para continuar..."
	read -r
}

clear_screen() {
	printf "\033[2J\033[H"
}

sanitize_package_json() {
	if [ -f "package.json" ] && grep -q '"undefined"' package.json; then
		echo "🧹 Removendo entrada inválida '\"undefined\"' do package.json..."
		node -e '
			const fs = require("fs");
			const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
			if (pkg.dependencies) delete pkg.dependencies.undefined;
			if (pkg.devDependencies) delete pkg.devDependencies.undefined;
			fs.writeFileSync("package.json", JSON.stringify(pkg, null, 2) + "\n");
		'
	fi
}

run_project() {
	echo ""
	echo "Iniciando servidor Metro (Expo)..."
	npx expo start
}

open_vscode() {
	echo ""
	echo "Abrindo VS Code..."
	code . &
}

setup_and_repair() {
	echo ""
	echo "🔧 Setup e reparo completo do projeto..."
	echo "Node: $(node -v 2>/dev/null || echo 'não encontrado') | npm: $(npm -v 2>/dev/null || echo 'não encontrado')"
	echo ""

	echo -n "Garantir/instalar Node ($nodejs_version) e npm via pacman? [s/N]: "
	read -r pkg_ans
	if [[ "${pkg_ans,,}" =~ ^(s|sim|y|yes)$ ]]; then
		sudo pacman -S "$nodejs_version" npm --needed || {
			echo "❌ Falha ao instalar Node/npm."
			pause
			return 1
		}
		hash -r
	fi

	sanitize_package_json

	echo ""
	echo -n "Limpar node_modules, package-lock.json, yarn.lock e cache do npm? [s/N]: "
	read -r clean_ans
	if [[ "${clean_ans,,}" =~ ^(s|sim|y|yes)$ ]]; then
		rm -rf node_modules package-lock.json yarn.lock
		npm cache clean --force
		echo "Arquivos antigos e cache removidos."
	fi

	echo ""
	echo "1/3 Instalando e sincronizando package-lock.json..."
	if ! npm install --legacy-peer-deps; then
		echo "❌ Falha no npm install --legacy-peer-deps."
		pause
		return 1
	fi

	echo ""
	echo "2/3 Alinhando dependências com o Expo..."
	if ! NPM_CONFIG_LEGACY_PEER_DEPS=true npx expo install --fix; then
		echo "❌ Falha no npx expo install --fix."
		pause
		return 1
	fi

	echo ""
	echo "3/3 Verificando saúde do projeto (npx expo-doctor)..."
	npx expo-doctor

	pause
}

update_sdk() {
	echo ""
	echo -e "Atualizando para Expo SDK $sdk_version (Node: $(node -v 2>/dev/null || echo '?'))\nhttps://wiki.archlinux.org/title/Node.js"

	sanitize_package_json

	echo -n "Limpar node_modules e lockfiles antes de atualizar? [S/n]: "
	read -r clean_sdk

	if [[ ! "${clean_sdk,,}" =~ ^(n|nao|não)$ ]]; then
		rm -rf node_modules package-lock.json yarn.lock
		npm cache clean --force
	fi

	if ! npm install --legacy-peer-deps; then
		echo "❌ Falha no npm install."
		pause
		return 1
	fi

	NPM_CONFIG_LEGACY_PEER_DEPS=true npx expo install "expo@^$sdk_version" "expo-router@^$sdk_version"
	NPM_CONFIG_LEGACY_PEER_DEPS=true npx expo install --fix
	npx expo config
	npx expo-doctor
	pause
	npx expo start -c
}

check_expo_login() {
	echo "Verificando status do login no Expo..."
	local login_status
	login_status=$(npx expo whoami 2>&1)
	local exit_code=$?

	if [ "$exit_code" -eq 0 ] && [[ "$login_status" != *"Not logged in"* ]]; then
		echo "Logado como: $login_status"
		return 0
	fi

	echo "Você não está logado no Expo."
	npx expo login
}

build_apk_cloud() {
	echo ""
	echo "☁️ Iniciando build na nuvem (EAS)..."

	if ! check_expo_login; then
		pause
		return 1
	fi

	npx eas-cli@latest update:configure
	npx eas-cli@latest build -p android --profile preview --clear-cache

	pause
}

local_build_req() {
	echo ""
	echo "Instalando dependências nativas para Arch Linux..."
	sudo pacman -S --needed jdk17-openjdk
	sudo archlinux-java set java-17-openjdk
	yay -S --needed android-studio
	pause
}

build_apk_local() {
	echo ""
	echo "💻 Iniciando build LOCAL do APK..."

	if [ -z "$ANDROID_HOME" ]; then
		export ANDROID_HOME=$HOME/Android/Sdk
		export PATH=$PATH:$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools:$ANDROID_HOME/cmdline-tools/latest/bin
	fi

	if [ ! -f "eas.json" ]; then
		echo "❌ Erro: O arquivo eas.json não foi encontrado."
		pause
		return 1
	fi

	npx eas-cli@latest build -p android --profile preview --local

	if [ $? -eq 0 ]; then
		echo "✅ Build local concluído com sucesso!"
	else
		echo "❌ Erro no build local."
	fi

	pause
}

git_pull() {
	echo ""
	echo "🔄 Puxando atualizações do repositório remoto (git pull)..."
	git pull
	pause
}

git_push() {
	echo ""
	echo "🚀 Enviando alterações para o repositório (git push)..."
	git status
	echo ""
	echo -n "Digite a mensagem do commit: "
	read -r commit_msg

	if [ -z "$commit_msg" ]; then
		commit_msg="att"
	fi

	git add .
	git commit -m "$commit_msg"
	git push
	pause
}

OPCOES=(
	"Rodar Projeto (npx expo start)|run_project"
	"Abrir no VS Code|open_vscode"
	"---"
	"Setup e Reparar Projeto (Deps + Lockfile + Fix + Doctor)|setup_and_repair"
	"Atualizar para Expo SDK \$sdk_version|update_sdk"
	"---"
	"Buildar APK em Nuvem (EAS Build)|build_apk_cloud"
	"Buildar APK Localmente (EAS Local)|build_apk_local"
	"Instalar Requisitos Android Studio (Arch)|local_build_req"
	"---"
	"Git Pull|git_pull"
	"Git Push|git_push"
)

show_menu() {
	clear_screen
	echo "---------------------------------------------"
	echo "  Gerenciador de Projeto Expo"
	echo "---------------------------------------------"

	local num=1
	for item in "${OPCOES[@]}"; do
		if [[ "$item" == "---" ]]; then
			echo "---------------------------------------------"
		else
			local rotulo="${item%%|*}"
			rotulo="${rotulo//\$sdk_version/$sdk_version}"
			printf "%d.  %s\n" "$num" "$rotulo"
			((num++))
		fi
	done

	echo "---------------------------------------------"
	echo "0. Sair"
	echo "---------------------------------------------"
	echo -n "Escolha uma opção: "
}

expo_menu() {
	while true; do
		show_menu
		read -r choice

		if [[ "$choice" == "0" ]]; then
			echo ""
			echo "Saindo. Até mais!"
			exit 0
		fi

		local -a funcoes=()
		for item in "${OPCOES[@]}"; do
			if [[ "$item" != "---" ]]; then
				funcoes+=("${item##*|}")
			fi
		done

		if [[ "$choice" =~ ^[0-9]+$ ]] && (( choice >= 1 && choice <= ${#funcoes[@]} )); then
			"${funcoes[$((choice - 1))]}"
		else
			echo ""
			echo "Opção inválida."
			pause
		fi
	done
}

expo_menu