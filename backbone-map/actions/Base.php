<?php

namespace Modules\BackboneMap\Actions;

use CController;
use CControllerResponseData;

abstract class Base extends CController {

	protected function canEdit(): bool {
		return $this->getUserType() >= USER_TYPE_ZABBIX_ADMIN;
	}

	protected function checkPermissions(): bool {
		return $this->getUserType() >= USER_TYPE_ZABBIX_USER;
	}

	protected function json(array $data): void {
		$this->setResponse(new CControllerResponseData([
			'main_block' => json_encode($data, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE)
		]));
	}
}
