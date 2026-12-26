<?php

namespace Modules\BackboneMap\Actions;

use API;

/**
 * Histórico de entrada e saída de uma porta, resumido em até 120 pontos para o gráfico do painel.
 */
class MapHistory extends Base {

	private const POINTS = 120;
	private const MAX_ROWS = 20000;

	protected function init(): void {
		$this->disableCsrfValidation();
	}

	protected function checkInput(): bool {
		$ret = $this->validateInput([
			'in' => 'db items.itemid',
			'out' => 'db items.itemid',
			'hours' => 'required|in 1,6,24,168,720'
		]);

		if (!$ret) {
			$this->json(['error' => 'Parâmetros inválidos.']);
		}

		return $ret;
	}

	protected function doAction(): void {
		$to = time();
		$from = $to - (int) $this->getInput('hours') * 3600;
		$result = ['from' => $from, 'to' => $to, 'in' => [], 'out' => []];

		foreach (['in', 'out'] as $role) {
			if (!$this->hasInput($role)) {
				continue;
			}

			// A API só devolve o item se o usuário puder ver o host.
			$items = API::Item()->get([
				'output' => ['itemid', 'value_type'],
				'itemids' => $this->getInput($role),
				'filter' => ['value_type' => [ITEM_VALUE_TYPE_FLOAT, ITEM_VALUE_TYPE_UINT64]]
			]);

			if ($items) {
				$result[$role] = self::summarize($this->load($items[0], $from, $to), $from, $to);
			}
		}

		$this->json($result);
	}

	/** Linhas [hora, média, máximo, mínimo]. Uma semana ou mais vem das médias por hora; o resto, do histórico. */
	private function load(array $item, int $from, int $to): array {
		$sources = $to - $from > 86400 ? ['trends', 'history'] : ['history', 'trends'];

		foreach ($sources as $source) {
			$rows = $source === 'trends' ? $this->loadTrends($item, $from, $to) : $this->loadHistory($item, $from, $to);

			if ($rows) {
				return $rows;
			}
		}

		return [];
	}

	private function loadHistory(array $item, int $from, int $to): array {
		$rows = API::History()->get([
			'output' => ['clock', 'value'],
			'history' => $item['value_type'],
			'itemids' => $item['itemid'],
			'time_from' => $from,
			'time_till' => $to,
			'sortfield' => 'clock',
			'sortorder' => ZBX_SORT_DOWN,
			'limit' => self::MAX_ROWS
		]);

		return array_map(static fn(array $row): array =>
			[(int) $row['clock'], (float) $row['value'], (float) $row['value'], (float) $row['value']], array_reverse($rows ?: []));
	}

	private function loadTrends(array $item, int $from, int $to): array {
		$rows = API::Trend()->get([
			'output' => ['clock', 'value_avg', 'value_max', 'value_min'],
			'itemids' => $item['itemid'],
			'time_from' => $from,
			'time_till' => $to
		]);

		$rows = array_map(static fn(array $row): array =>
			[(int) $row['clock'], (float) $row['value_avg'], (float) $row['value_max'], (float) $row['value_min']], $rows ?: []);
		usort($rows, static fn(array $a, array $b): int => $a[0] <=> $b[0]);

		return $rows;
	}

	private static function summarize(array $rows, int $from, int $to): array {
		$step = max(1, ($to - $from) / self::POINTS);
		$groups = [];

		foreach ($rows as $row) {
			$clock = $row[0];
			$groups[(int) min(self::POINTS - 1, floor(($clock - $from) / $step))][] = $row;
		}

		$points = [];
		foreach ($groups as $group) {
			$count = count($group);
			$points[] = [
				(int) round(array_sum(array_column($group, 0)) / $count),
				round(array_sum(array_column($group, 1)) / $count, 2),
				round(max(array_column($group, 2)), 2),
				round(min(array_column($group, 3)), 2)
			];
		}

		return $points;
	}
}
