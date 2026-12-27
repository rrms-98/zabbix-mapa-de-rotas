<?php

namespace Modules\BackboneMap\Actions;

use API;
use CWebUser;
use Exception;
use Modules\BackboneMap\Includes\Store;

/**
 * Todas as gravações. Só administradores, com token CSRF.
 */
class MapEdit extends Base {

	protected function init(): void {
		$this->setPostContentType(self::POST_CONTENT_TYPE_JSON);
	}

	protected function checkInput(): bool {
		$ret = $this->validateInput([
			'op' => 'required|in save_layer,delete_layer,save_objects,delete_objects,replace_objects,save_animation,save_sound,save_info,save_refs,find_hosts,save_group,delete_group,save_device',
			'payload' => 'required|array'
		]);

		if (!$ret) {
			$this->json(['error' => 'Pedido inválido.']);
		}

		return $ret;
	}

	protected function checkPermissions(): bool {
		return $this->canEdit();
	}

	protected function doAction(): void {
		$payload = $this->getInput('payload');
		$result = [];

		DBstart();

		try {
			switch ($this->getInput('op')) {
				case 'save_layer':
					$result['layerid'] = Store::saveLayer(
						isset($payload['layerid']) ? Store::id($payload['layerid']) : null,
						(string) ($payload['name'] ?? ''), (bool) ($payload['visible'] ?? true)
					);
					break;

				case 'delete_layer':
					Store::deleteLayer(Store::id($payload['layerid'] ?? ''));
					break;

				case 'save_objects':
					$result['objectids'] = Store::saveObjects($payload['objects'] ?? []);
					break;

				case 'save_info':
					$info = $payload['info'] ?? null;

					if (isset($info['fault']) && is_array($info['fault'])) {
						$info['fault'] = ['time' => time(), 'user' => CWebUser::$data['username'] ?? ''] + $info['fault'];
					}

					Store::saveInfo(Store::id($payload['objectid'] ?? ''), $info);
					break;

				case 'save_group':
					$result['groupid'] = Store::saveGroup(
						isset($payload['groupid']) ? Store::id($payload['groupid']) : null, $payload
					);
					break;

				case 'delete_group':
					Store::deleteGroup(Store::id($payload['groupid'] ?? ''));
					break;

				case 'save_device':
					Store::saveDevice(Store::id($payload['hostid'] ?? ''), $payload['model'] ?? null, $payload['supply'] ?? null);
					break;

				case 'save_refs':
					$result['count'] = Store::saveRefs($payload['refs'] ?? null);
					break;

				// Restauração: acha neste Zabbix os hosts que estavam no backup, pelo nome técnico.
				case 'find_hosts':
					$names = array_values(array_filter((array) ($payload['hosts'] ?? []), 'is_string'));
					$hosts = $names ? API::Host()->get(['output' => ['hostid', 'host'], 'filter' => ['host' => $names]]) : [];
					$result['hosts'] = (object) array_column($hosts, 'hostid', 'host');
					break;

				case 'save_sound':
					Store::saveSound($payload['sound'] ?? null);
					break;

				case 'save_animation':
					Store::saveAnimation($payload['animation'] ?? null);
					break;

				case 'delete_objects':
					Store::deleteObjects($payload['objectids'] ?? []);
					break;

				// Juntar rotas: grava a rota final e apaga as que foram incorporadas, ou nada.
				case 'replace_objects':
					$result['objectids'] = Store::saveObjects($payload['objects'] ?? []);
					$gone = array_values(array_diff($payload['objectids'] ?? [], $result['objectids']));

					if ($gone && $result['objectids']) {
						Store::moveRoutes($gone, $result['objectids'][0]);
					}
					Store::deleteObjects($gone);
					break;
			}

			if (!DBend(true)) {
				throw new Exception('Falha ao gravar no banco.');
			}
		}
		catch (\Throwable $e) {
			DBend(false);
			$result = ['error' => $e instanceof \Error ? 'Dados inválidos.' : $e->getMessage()];
		}

		$this->json($result);
	}
}
