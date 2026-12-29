<?php

namespace Modules\BackboneMap\Actions;

use API;

/**
 * O que está ligado em cada porta de um host, lido dos vizinhos LLDP que o Zabbix coleta.
 */
class MapLinks extends Base {

	private const NEIGHBORS = 'lldp.neighbors';
	// Itens que guardam o nome configurado no equipamento. É por ele que os vizinhos o anunciam.
	private const NAMES = ['lldp.local.name', 'system.name', 'huawei.system.name', 'system.hostname'];

	protected function init(): void {
		$this->disableCsrfValidation();
	}

	protected function checkInput(): bool {
		$ret = $this->validateInput(['hostid' => 'required|db hosts.hostid']);

		if (!$ret) {
			$this->json(['error' => 'Parâmetros inválidos.']);
		}

		return $ret;
	}

	protected function doAction(): void {
		$items = API::Item()->get([
			'output' => ['itemid', 'hostid', 'key_', 'lastvalue', 'lastclock'],
			'selectHosts' => ['hostid', 'name'],
			'filter' => ['key_' => array_merge([self::NEIGHBORS], self::NAMES), 'status' => ITEM_STATUS_ACTIVE],
			'monitored' => true
		]) ?: [];

		$links = self::resolve($this->getInput('hostid'), $items, time());

		// Host sem item com o nome do sistema: ainda pode estar cadastrado com o mesmo nome que ele anuncia.
		$missing = array_unique(array_column(array_filter($links, static fn(array $link): bool => !$link['hosts']), 'name'));
		$hosts = $missing ? API::Host()->get(['output' => ['hostid', 'name'], 'filter' => ['name' => array_values($missing)]]) ?: [] : [];

		$this->json(['links' => self::fill($links, $hosts)]);
	}

	public static function fill(array $links, array $hosts): array {
		foreach ($links as &$link) {
			foreach ($link['hosts'] ? [] : $hosts as $host) {
				if (self::plain($host['name']) === self::plain($link['name'])) {
					$link['hosts'][] = ['hostid' => (string) $host['hostid'], 'name' => $host['name']];
				}
			}
		}
		unset($link);

		return $links;
	}

	/** Vale o que o próprio host informa. Porta que ele não informa vem do vizinho que diz estar ligado nela. */
	public static function resolve(string $hostid, array $items, int $now): array {
		$hosts = [];
		$named = [];
		$lists = [];

		foreach ($items as $item) {
			$id = (string) $item['hostid'];
			$hosts[$id] = $item['hosts'][0]['name'];
			$named[self::plain($hosts[$id])][$id] = true;

			if ($item['lastclock'] <= 0) {
				continue;
			}
			if ($item['key_'] === self::NEIGHBORS) {
				$list = json_decode($item['lastvalue'], true);
				$lists[$id] = ['age' => max(0, $now - (int) $item['lastclock']), 'list' => is_array($list) ? array_filter($list, 'is_array') : []];
			}
			else {
				$named[self::plain($item['lastvalue'])][$id] = true;
			}
		}
		unset($named['']);

		$text = static fn(array $one, string $key): string => is_string($one[$key] ?? null) ? mb_substr($one[$key], 0, 200) : '';
		$found = static function (string $name) use ($named, $hosts): array {
			$result = [];

			foreach (array_keys($named[self::plain($name)] ?? []) as $id) {
				$result[] = ['hostid' => (string) $id, 'name' => $hosts[$id]];
			}

			return $result;
		};
		$result = [];
		$known = [];

		foreach ($lists[$hostid]['list'] ?? [] as $one) {
			$port = $text($one, 'port');

			if ($port !== '' && $text($one, 'name') !== '') {
				$known[self::port($port)] = true;
				$result[] = ['port' => $port, 'name' => $text($one, 'name'), 'peer' => $text($one, 'peer'), 'hosts' => $found($text($one, 'name')), 'age' => $lists[$hostid]['age'], 'own' => true];
			}
		}

		foreach ($lists as $id => ['age' => $age, 'list' => $list]) {
			if ((string) $id === $hostid) {
				continue;
			}

			foreach ($list as $one) {
				$port = $text($one, 'peer');

				if ($port !== '' && isset($named[self::plain($text($one, 'name'))][$hostid]) && !isset($known[self::port($port)])) {
					$known[self::port($port)] = true;
					$result[] = ['port' => $port, 'name' => $hosts[$id], 'peer' => $text($one, 'port'), 'hosts' => [['hostid' => (string) $id, 'name' => $hosts[$id]]], 'age' => $age, 'own' => false];
				}
			}
		}

		return $result;
	}

	/** O mesmo nome aparece com traço num lugar e sublinhado no outro. */
	private static function plain(string $name): string {
		return preg_replace('/[\s._-]+/', '-', mb_strtolower(trim($name)));
	}

	private static function port(string $name): string {
		return preg_replace('/\s+/', '', mb_strtolower($name));
	}
}
