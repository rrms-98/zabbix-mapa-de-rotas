<?php

namespace Modules\BackboneMap\Actions;

use API;
use Modules\BackboneMap\Includes\Store;

/**
 * Camadas e objetos. Portas de hosts que o usuário não pode ver saem sem identificação.
 */
class MapData extends Base {

	protected function init(): void {
		$this->disableCsrfValidation();
	}

	protected function checkInput(): bool {
		return true;
	}

	protected function doAction(): void {
		$objects = Store::getObjects();
		$infos = Store::getInfos();
		$groups = Store::getGroups();
		$hostids = [];

		foreach ($groups as $group) {
			$hostids += array_fill_keys(array_column($group['lag'], 'hostid'), true);
		}

		foreach ($objects as $object) {
			if ($object['hostid']) {
				$hostids[$object['hostid']] = true;
			}
			$hostids += array_fill_keys($infos[$object['objectid']]['hosts'] ?? [], true)
				+ array_fill_keys($infos[$object['objectid']]['env'] ?? [], true);
			foreach ($object['links'] as $link) {
				foreach ($link as $end) {
					$hostids[$end['hostid']] = true;
				}
			}
		}

		$hosts = $hostids
			? API::Host()->get(['output' => ['hostid', 'name'], 'hostids' => array_keys($hostids), 'preservekeys' => true])
			: [];

		// Do caminho sai só a posição do par de portas na rota: o host pode ser um que o usuário não vê.
		$lags = [];
		foreach ($groups as $groupid => $group) {
			foreach ($group['lag'] as &$end) {
				$end = isset($hosts[$end['hostid']]) ? $end + ['host_name' => $hosts[$end['hostid']]['name']] : ['keep' => 0];
			}
			unset($end);

			foreach ($group['paths'] as &$path) {
				foreach ($path as &$member) {
					if (isset($member['pair'])) {
						$member['pair'] = array_key_first(Store::memberLinks($member, $objects[$member['route']]['links'] ?? [])) ?? -1;
					}
				}
				unset($member);
			}
			unset($path);

			$lags[] = ['groupid' => (string) $groupid, 'lag' => (object) $group['lag']] + $group;
		}

		foreach ($objects as $objectid => &$object) {
			$info = $infos[$objectid] ?? [];

			if (!empty($info['hosts'])) {
				$object['hosts'] = array_map(
					static fn($hostid): array => ['hostid' => (string) $hostid, 'host_name' => $hosts[$hostid]['name'] ?? null,
						'u' => $info['rack'][$hostid] ?? null] + (isset($info['spot'][$hostid]) ? ['r' => $info['spot'][$hostid]] : []),
					array_values(array_filter([$object['hostid'], ...$info['hosts']]))
				);
			}
			elseif ($object['hostid'] && isset($info['rack'][$object['hostid']])) {
				$object['u'] = $info['rack'][$object['hostid']];
			}
			if (empty($info['hosts']) && $object['hostid'] && isset($info['spot'][$object['hostid']])) {
				$object['r'] = $info['spot'][$object['hostid']];
			}
			if (!empty($info['env'])) {
				$object['env'] = array_map(
					static fn($hostid): array => ['hostid' => (string) $hostid, 'host_name' => $hosts[$hostid]['name'] ?? null], $info['env']
				);
			}
			unset($info['hosts'], $info['rack'], $info['spot'], $info['env']);

			$object['info'] = (object) $info;
			$object['type'] = (int) $object['type'];
			$object['width'] = (int) $object['width'];
			$object['length_m'] = (int) $object['length_m'];

			if ($object['hostid']) {
				$object['host_name'] = $hosts[$object['hostid']]['name'] ?? null;
			}

			foreach ($object['links'] as $index => &$link) {
				foreach ($link as &$end) {
					$end = isset($hosts[$end['hostid']])
						? $end + ['host_name' => $hosts[$end['hostid']]['name']]
						: ['keep' => $index];
				}
				unset($end);
			}
			unset($link);
		}
		unset($object);

		$this->json(['animation' => Store::getConfig('animation'), 'sound' => Store::getConfig('sound'), 'layers' => Store::getLayers(), 'objects' => array_values($objects), 'groups' => $lags,
			'devices' => (object) array_intersect_key(Store::getDevices(), $hosts)]);
	}
}
