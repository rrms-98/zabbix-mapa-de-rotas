#!/usr/bin/env bash
#
# Instala, atualiza ou remove o módulo "Mapa de rotas" do Zabbix.
# Serve para Zabbix em Docker e para Zabbix instalado direto na máquina.
#
#   sudo ./install.sh                     descobre sozinho onde está o Zabbix
#   sudo ./install.sh --help              mostra as opções

set -euo pipefail

MODULE=backbone-map
REPO=https://github.com/rrms-98/zabbix-mapa-de-rotas
MARK='# Criado pelo install.sh do Mapa de rotas'

MODE=''; ACTION=install; CONTAINER=''; WEBROOT=''; YES=0; TMP=''

say()  { printf '%s\n' "$*"; }
fail() { printf 'ERRO: %s\n' "$*" >&2; exit 1; }
cleanup() { [ -z "$TMP" ] || rm -rf -- "$TMP"; }
trap cleanup EXIT

usage() {
	cat <<'H'
Uso: sudo ./install.sh [opções]

  --docker            instala no container web do Zabbix
  --native            instala no Zabbix desta máquina
  --container NOME    qual container web usar, quando há mais de um
  --path PASTA        pasta do frontend, quando não é a padrão
  --uninstall         remove o módulo (as rotas continuam no banco)
  -y, --yes           não pede confirmação
  -h, --help          mostra esta ajuda
H
}

while [ $# -gt 0 ]; do
	case $1 in
		--docker) MODE=docker ;;
		--native) MODE=native ;;
		--container) [ $# -gt 1 ] || fail 'Falta o nome do container.'; CONTAINER=$2; MODE=docker; shift ;;
		--path) [ $# -gt 1 ] || fail 'Falta a pasta.'; WEBROOT=${2%/}; MODE=native; shift ;;
		--uninstall) ACTION=uninstall ;;
		-y|--yes) YES=1 ;;
		-h|--help) usage; exit 0 ;;
		*) usage >&2; fail "Opção desconhecida: $1" ;;
	esac
	shift
done

confirm() {
	[ "$YES" = 1 ] && return 0
	local answer=''
	# Pelo /dev/tty a pergunta funciona também com "curl ... | sudo bash".
	if ! { printf '%s [s/N] ' "$1" > /dev/tty && read -r answer < /dev/tty; } 2>/dev/null; then
		fail 'Não há terminal para confirmar. Rode de novo com --yes.'
	fi
	case $answer in [sSyY]*) ;; *) say 'Cancelado.'; exit 1 ;; esac
}

# ---------- arquivos do módulo ----------

find_source() {
	local here
	here=$(cd "$(dirname "${BASH_SOURCE[0]:-.}")" 2>/dev/null && pwd || pwd)
	if [ -f "$here/$MODULE/manifest.json" ]; then
		SOURCE=$here/$MODULE
		return
	fi
	command -v curl >/dev/null || fail 'É preciso ter o curl para baixar o módulo.'
	command -v tar >/dev/null || fail 'É preciso ter o tar para abrir o módulo.'
	say 'Baixando o módulo do GitHub...'
	TMP=$(mktemp -d)
	curl -fsSL "$REPO/archive/refs/heads/main.tar.gz" | tar xz -C "$TMP" --strip-components=1 \
		|| fail 'Não consegui baixar o módulo. Confira o acesso ao github.com.'
	SOURCE=$TMP/$MODULE
	[ -f "$SOURCE/manifest.json" ] || fail 'O arquivo baixado não tem o módulo.'
}

version_of() { sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' "$1/manifest.json"; }

is_ours() { grep -q "\"id\": *\"$MODULE\"" "$1/manifest.json" 2>/dev/null; }

# Esvazia sem apagar a pasta: ela pode estar montada em um container.
empty_dir() {
	[ -n "$(ls -A "$1")" ] || return 0
	is_ours "$1" || fail "A pasta $1 já existe e não é deste módulo. Nada foi alterado."
	find "$1" -mindepth 1 -delete
}

copy_module() {
	local dest=$1
	mkdir -p "$dest"
	[ "$(cd "$dest" && pwd -P)" != "$(cd "$SOURCE" && pwd -P)" ] \
		|| fail 'O módulo já está nessa pasta. Rode o instalador a partir de outra cópia.'
	empty_dir "$dest"
	cp -R "$SOURCE/." "$dest/"
	chmod -R u=rwX,go=rX "$dest"
	if command -v restorecon >/dev/null; then restorecon -R "$dest" 2>/dev/null || true; fi
}

check_version() {
	local version=$1 major
	major=${version%%.*}
	case $major in ''|*[!0-9]*) say 'Aviso: não consegui ler a versão do Zabbix.'; return ;; esac
	[ "$major" -ge 7 ] || fail "O módulo precisa do Zabbix 7.0 ou mais novo. Este é o $version."
	say "Zabbix $version encontrado."
}

READ_VERSION="s/.*'ZABBIX_VERSION',[[:space:]]*'\([^']*\)'.*/\1/p"

next_steps() {
	cat <<'H'

Agora, no Zabbix, com um usuário Super admin:
  1. Administração > Geral > Módulos
  2. Procurar diretório
  3. Ative "Mapa de rotas"
  4. Abra Monitoramento > Mapa de rotas

Se foi uma atualização, basta recarregar a página com Ctrl+F5.
H
}

data_note() {
	cat <<'H'

As rotas continuam no banco. Para apagar também os dados, rode no banco do Zabbix:
  DROP TABLE bbmap_object; DROP TABLE bbmap_layer; DROP TABLE bbmap_config;
H
}

# ---------- instalado na máquina ----------

find_webroot() {
	local path
	for path in /usr/share/zabbix/ui /usr/share/zabbix /usr/share/webapps/zabbix \
			/var/www/html/zabbix /var/www/zabbix /var/www/html /usr/local/www/zabbix*; do
		if [ -f "$path/zabbix.php" ] && [ -d "$path/include/classes" ]; then printf '%s' "$path"; return; fi
	done
}

run_native() {
	[ -n "$WEBROOT" ] || WEBROOT=$(find_webroot)
	[ -n "$WEBROOT" ] || fail 'Não achei o frontend do Zabbix. Informe a pasta com --path.'
	[ -f "$WEBROOT/zabbix.php" ] || fail "$WEBROOT não é a pasta do frontend do Zabbix."
	local dest=$WEBROOT/modules/$MODULE

	if [ "$ACTION" = uninstall ]; then
		[ -d "$dest" ] || fail "O módulo não está instalado em $dest."
		is_ours "$dest" || fail "A pasta $dest não é deste módulo."
		confirm "Remover $dest?"
		rm -rf -- "$dest"
		say 'Módulo removido.'
		data_note
		return
	fi

	check_version "$(sed -n "$READ_VERSION" "$WEBROOT/include/defines.inc.php" | head -n 1)"
	find_source
	confirm "Instalar a versão $(version_of "$SOURCE") em $dest?"
	copy_module "$dest"
	say "Instalado em $dest"
	next_steps
}

# ---------- docker ----------

label() { docker inspect -f "{{index .Config.Labels \"com.docker.compose.$1\"}}" "$CONTAINER"; }

web_containers() {
	docker ps --format '{{.Names}} {{.Image}}' | awk '$2 ~ /zabbix-(web|frontend)/ && $2 !~ /web-service/ {print $1}'
}

pick_container() {
	if [ -z "$CONTAINER" ]; then
		local found
		found=$(web_containers)
		[ -n "$found" ] || fail 'Não achei um container web do Zabbix rodando. Informe com --container.'
		[ "$(printf '%s\n' "$found" | wc -l)" -eq 1 ] \
			|| fail "Há mais de um container web: $(printf '%s ' $found)- escolha com --container."
		CONTAINER=$found
	fi
	docker inspect "$CONTAINER" >/dev/null 2>&1 || fail "O container $CONTAINER não existe."
	[ "$(docker inspect -f '{{.State.Running}}' "$CONTAINER")" = true ] || fail "O container $CONTAINER está parado."

	local path
	for path in /usr/share/zabbix/ui /usr/share/zabbix; do
		if docker exec "$CONTAINER" test -f "$path/zabbix.php"; then WEBROOT=$path; break; fi
	done
	[ -n "$WEBROOT" ] || fail "O container $CONTAINER não tem o frontend do Zabbix."
}

# Pasta da máquina que já aparece no container como a do módulo, se houver.
mounted_dir() {
	docker inspect -f '{{range .Mounts}}{{.Destination}}|{{.Source}}{{"\n"}}{{end}}' "$CONTAINER" \
		| awk -F'|' -v m="$WEBROOT/modules" -v n="$MODULE" \
			'$1 == m "/" n {d = $2} $1 == m && !d {d = $2 "/" n} END {print d}'
}

compose_up() {
	local dir=$1 files=$2 extra=$3 args=() file env
	local IFS=,
	for file in $files; do args+=(-f "$file"); done
	[ -z "$extra" ] || args+=(-f "$extra")
	env=$(label project.environment_file)
	for file in $env; do case $file in ''|'<no value>') ;; *) args+=(--env-file "$file") ;; esac; done
	unset IFS
	args=(-p "$(label project)" --project-directory "$dir" "${args[@]}")
	docker compose "${args[@]}" config -q || return 1
	docker compose "${args[@]}" up -d --no-deps "$SERVICE"
}

wait_module() {
	local i
	for i in $(seq 30); do
		if docker exec "$CONTAINER" test -r "$WEBROOT/modules/$MODULE/manifest.json" 2>/dev/null; then return 0; fi
		sleep 1
	done
	fail 'O container subiu, mas não enxerga o módulo. Veja: docker logs '"$CONTAINER"
}

manual_volume() {
	cat <<H

Os arquivos já estão em $1
Falta montar a pasta. No seu arquivo do compose, no serviço "$SERVICE", acrescente:

    volumes:
      - $1:$WEBROOT/modules/$MODULE:ro

e aplique com: docker compose up -d $SERVICE
H
}

run_docker() {
	command -v docker >/dev/null || fail 'O docker não está instalado nesta máquina.'
	docker info >/dev/null 2>&1 || fail 'Sem acesso ao docker. Rode com sudo.'
	pick_container
	say "Container: $CONTAINER"

	local mounted dir files first override
	mounted=$(mounted_dir)
	dir=$(label project.working_dir); [ "$dir" != '<no value>' ] || dir=''
	files=$(label project.config_files); [ "$files" != '<no value>' ] || files=''
	SERVICE=$(label service)
	first=${files%%,*}
	case $(basename "${first:-x}") in
		compose.yaml|compose.yml|docker-compose.yaml|docker-compose.yml)
			override=${first%.*}.override.${first##*.} ;;
		*) override='' ;;
	esac

	if [ "$ACTION" = uninstall ]; then
		uninstall_docker "$mounted" "$dir" "$files" "$override"
		return
	fi

	check_version "$(docker exec "$CONTAINER" sed -n "$READ_VERSION" "$WEBROOT/include/defines.inc.php" | head -n 1)"
	find_source
	local version
	version=$(version_of "$SOURCE")

	# Já montado: é só trocar os arquivos, sem reiniciar nada.
	if [ -n "$mounted" ]; then
		confirm "Atualizar para a versão $version em $mounted?"
		copy_module "$mounted"
		wait_module
		say 'Módulo atualizado. O container não precisou reiniciar.'
		next_steps
		return
	fi

	# Sem compose não dá para acrescentar um volume sem recriar o container na mão.
	if [ -z "$dir" ] || [ ! -d "$dir" ] || ! docker compose version >/dev/null 2>&1; then
		say 'Este container não é gerenciado por um compose que eu consiga alterar.'
		confirm "Copiar a versão $version para dentro do container $CONTAINER?"
		docker exec -u root "$CONTAINER" rm -rf "$WEBROOT/modules/$MODULE"
		docker cp "$SOURCE" "$CONTAINER:$WEBROOT/modules/$MODULE"
		docker exec -u root "$CONTAINER" chmod -R a+rX "$WEBROOT/modules/$MODULE"
		wait_module
		say 'Instalado. ATENÇÃO: se o container for recriado, o módulo some e é preciso rodar de novo.'
		say "Para ficar permanente, recrie o container com -v PASTA:$WEBROOT/modules/$MODULE:ro"
		next_steps
		return
	fi

	local dest=$dir/modules/$MODULE
	if [ -z "$override" ] || [ -e "$override" ] || [ "$files" != "$first" ]; then
		confirm "Copiar a versão $version para $dest?"
		copy_module "$dest"
		manual_volume "$dest"
		next_steps
		return
	fi

	say "Vou copiar o módulo para $dest,"
	say "criar $override"
	say "e recriar só o container $CONTAINER. O site do Zabbix fica fora por alguns segundos."
	confirm "Instalar a versão $version?"
	copy_module "$dest"
	cat > "$override" <<H
$MARK
services:
  $SERVICE:
    volumes:
      - "$dest:$WEBROOT/modules/$MODULE:ro"
H
	if ! compose_up "$dir" "$files" "$override"; then
		rm -f -- "$override"
		fail 'O docker compose recusou a mudança. Desfiz o arquivo criado; confira o erro acima.'
	fi
	wait_module
	say "Instalado em $dest"
	next_steps
}

uninstall_docker() {
	local mounted=$1 dir=$2 files=$3 override=$4 file rest=''
	if [ -z "$mounted" ]; then
		docker exec "$CONTAINER" test -d "$WEBROOT/modules/$MODULE" || fail 'O módulo não está instalado neste container.'
		confirm "Remover o módulo de dentro do container $CONTAINER?"
		docker exec -u root "$CONTAINER" rm -rf "$WEBROOT/modules/$MODULE"
	elif [ -n "$override" ] && [ -f "$override" ] && [ "$(head -n 1 "$override")" = "$MARK" ]; then
		confirm "Remover o módulo, apagar $override e recriar o container $CONTAINER?"
		local IFS=,
		for file in $files; do [ "$file" = "$override" ] || rest=${rest:+$rest,}$file; done
		unset IFS
		compose_up "$dir" "$rest" '' || fail 'O docker compose recusou a mudança. Nada foi apagado.'
		rm -f -- "$override"
		is_ours "$mounted" && rm -rf -- "$mounted"
	else
		say "O volume foi configurado à mão. Tire do seu compose a linha que monta $mounted,"
		say "aplique com \"docker compose up -d $SERVICE\" e depois apague a pasta $mounted."
		return
	fi
	say 'Módulo removido.'
	data_note
}

# ---------- início ----------

[ "$(id -u)" = 0 ] || fail 'Rode como root: sudo ./install.sh'

if [ -z "$MODE" ]; then
	native=$(find_webroot)
	docker_web=''
	if command -v docker >/dev/null && docker info >/dev/null 2>&1; then docker_web=$(web_containers); fi
	if [ -n "$native" ] && [ -n "$docker_web" ]; then
		fail 'Achei o Zabbix nesta máquina e também em Docker. Escolha com --native ou --docker.'
	elif [ -n "$docker_web" ]; then MODE=docker
	elif [ -n "$native" ]; then MODE=native
	else fail 'Não achei o Zabbix. Use --path PASTA ou --container NOME.'
	fi
fi

"run_$MODE"
