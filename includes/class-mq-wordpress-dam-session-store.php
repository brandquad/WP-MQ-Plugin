<?php

if (! defined('ABSPATH')) {
	exit;
}

class MQ_WordPress_DAM_Session_Store {
	private const META_KEY = '_mq_dam_session';

	public function get(int $user_id): array {
		$value = get_user_meta($user_id, self::META_KEY, true);

		return is_array($value) ? $value : array();
	}

	public function save(int $user_id, array $payload): void {
		update_user_meta($user_id, self::META_KEY, $payload);
	}

	public function clear(int $user_id): void {
		delete_user_meta($user_id, self::META_KEY);
	}

	public function save_auth(int $user_id, string $domain, string $email, array $cookies): void {
		$this->save(
			$user_id,
			array(
				'domain'     => untrailingslashit($domain),
				'email'      => sanitize_email($email),
				'cookies'    => array_values(array_filter($cookies)),
				'updated_at' => time(),
			)
		);
	}

	public function get_cookie_header(int $user_id): string {
		$session = $this->get($user_id);

		if (empty($session['cookies']) || ! is_array($session['cookies'])) {
			return '';
		}

		return implode('; ', array_map('sanitize_text_field', $session['cookies']));
	}

	public function get_state(int $user_id): array {
		$session = $this->get($user_id);

		return array(
			'domain'        => isset($session['domain']) ? (string) $session['domain'] : '',
			'email'         => isset($session['email']) ? (string) $session['email'] : '',
			'authenticated' => ! empty($session['cookies']),
		);
	}
}
