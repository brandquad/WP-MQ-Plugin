<?php

if (! defined('ABSPATH')) {
	exit;
}

class MQ_WordPress_DAM_Client {
	private MQ_WordPress_DAM_Session_Store $store;

	public function __construct(MQ_WordPress_DAM_Session_Store $store) {
		$this->store = $store;
	}

	public function login(int $user_id, string $domain, string $email, string $password, string $code = ''): array {
		$payload = array(
			'email'    => $email,
			'password' => $password,
		);

		if ('' !== $code) {
			$payload['code'] = $code;
		}

		$response = wp_remote_post(
			untrailingslashit($domain) . '/api/public/login/',
			array(
				'timeout' => 20,
				'headers' => array(
					'Accept'       => 'application/json',
					'Content-Type' => 'application/json',
				),
				'body'    => wp_json_encode($payload),
			)
		);

		return $this->handle_json_response($response, $user_id, untrailingslashit($domain), $email, true);
	}

	public function session(int $user_id): array {
		$state = $this->store->get_state($user_id);
		if (empty($state['domain'])) {
			return array();
		}

		$response = $this->request(
			$user_id,
			$state['domain'],
			'/api/users/self/',
			'GET'
		);

		return $this->handle_json_response($response, $user_id, $state['domain'], $state['email']);
	}

	public function request_json(int $user_id, string $path, string $method = 'GET', array $body = array(), array $query = array()): array {
		$state = $this->store->get_state($user_id);

		if (empty($state['domain'])) {
			return array('error' => 'MQ session is not configured.');
		}

		$response = $this->request($user_id, $state['domain'], $path, $method, $body, $query);

		return $this->handle_json_response($response, $user_id, $state['domain'], $state['email']);
	}

	public function download_to_temp(int $user_id, string $url_or_path, string $filename = ''): array {
		$state = $this->store->get_state($user_id);

		if (empty($state['domain'])) {
			return array('error' => 'MQ session is not configured.');
		}

		$url      = $this->normalize_url($state['domain'], $url_or_path);
		$response = wp_remote_get(
			$url,
			array(
				'timeout' => 60,
				'headers' => $this->request_headers($user_id),
			)
		);

		if (is_wp_error($response)) {
			return array('error' => $response->get_error_message());
		}

		$status = wp_remote_retrieve_response_code($response);
		if ($status < 200 || $status >= 300) {
			return array('error' => sprintf('MQ download failed with status %d.', $status));
		}

		$tmp = wp_tempnam($filename ?: wp_basename(parse_url($url, PHP_URL_PATH) ?: 'mq-file'));
		if (! $tmp) {
			return array('error' => 'Failed to create a temporary file.');
		}

		$result = file_put_contents($tmp, wp_remote_retrieve_body($response));
		if (false === $result) {
			@unlink($tmp);
			return array('error' => 'Failed to write the downloaded file.');
		}

		$content_type = wp_remote_retrieve_header($response, 'content-type');
		$safe_name    = $filename ?: wp_basename(parse_url($url, PHP_URL_PATH) ?: 'mq-file');

		return array(
			'tmp_name' => $tmp,
			'name'     => sanitize_file_name($safe_name),
			'type'     => is_string($content_type) ? $content_type : '',
			'url'      => $url,
		);
	}

	private function request(int $user_id, string $domain, string $path, string $method = 'GET', array $body = array(), array $query = array()) {
		$url = $this->normalize_url($domain, $path);
		if (! empty($query)) {
			$url = add_query_arg($query, $url);
		}

		$args = array(
			'method'  => strtoupper($method),
			'timeout' => 30,
			'headers' => $this->request_headers($user_id),
		);

		if (! empty($body)) {
			$args['headers']['Content-Type'] = 'application/json';
			$args['body']                    = wp_json_encode($body);
		}

		return wp_remote_request($url, $args);
	}

	private function request_headers(int $user_id): array {
		$headers = array(
			'Accept' => 'application/json',
		);
		$cookie  = $this->store->get_cookie_header($user_id);

		if ('' !== $cookie) {
			$headers['Cookie'] = $cookie;
		}

		return $headers;
	}

	private function handle_json_response($response, int $user_id, string $domain, string $email, bool $save_auth = false): array {
		if (is_wp_error($response)) {
			return array('error' => $response->get_error_message());
		}

		$status = wp_remote_retrieve_response_code($response);
		$body   = wp_remote_retrieve_body($response);
		$data   = json_decode($body, true);
		$data   = is_array($data) ? $data : array();

		if ($status >= 400) {
			$message = $save_auth ? $this->resolve_login_error_message($data, $status) : ($data['detail'] ?? $data['message'] ?? sprintf('MQ request failed with status %d.', $status));
			return array_merge($data, array('error' => (string) $message, 'status' => $status));
		}

		$cookies = $this->extract_cookies($response);
		if ($save_auth) {
			if (! empty($cookies)) {
				$this->store->save_auth($user_id, $domain, $email, $cookies);
			} elseif (! empty($data['password_change_required'])) {
				$this->store->clear($user_id);
				$token   = isset($data['password_change_token']) ? (string) $data['password_change_token'] : '';
				$message = 'Для этого аккаунта требуется смена пароля в Mediaquad DAM.';

				if ('' !== $token) {
					$message .= ' Смените пароль в веб-интерфейсе DAM и повторите вход.';
				}

				return array_merge(
					$data,
					array(
						'error'  => $message,
						'status' => 400,
					)
				);
			} elseif (empty($data['tfa_code_required'])) {
				$this->store->clear($user_id);
				$message = $this->resolve_login_error_message($data, 400);

				return array_merge(
					$data,
					array(
						'error'  => (string) $message,
						'status' => 400,
					)
				);
			}
		}

		return $data;
	}

	private function extract_cookies($response): array {
		$cookies    = array();

		$cookie_objects = wp_remote_retrieve_cookies($response);
		if (is_array($cookie_objects)) {
			foreach ($cookie_objects as $cookie) {
				if (is_object($cookie) && method_exists($cookie, 'getHeaderValue')) {
					$header_value = (string) $cookie->getHeaderValue();
					if ('' !== trim($header_value)) {
						$cookies[] = trim($header_value);
					}
				} elseif (is_object($cookie) && isset($cookie->name) && isset($cookie->value)) {
					$pair = trim((string) $cookie->name) . '=' . trim((string) $cookie->value);
					if ('=' !== $pair) {
						$cookies[] = $pair;
					}
				}
			}
		}

		if (empty($cookies)) {
			$headers = wp_remote_retrieve_headers($response);

			if (is_object($headers) || is_array($headers)) {
				$set_cookie = method_exists($headers, 'offsetGet') ? $headers->offsetGet('set-cookie') : ($headers['set-cookie'] ?? array());
				$raw_values = is_array($set_cookie) ? $set_cookie : array($set_cookie);

				foreach ($raw_values as $value) {
					if (! is_string($value) || '' === $value) {
						continue;
					}
					$pair = explode(';', $value, 2)[0] ?? '';
					if ('' !== trim($pair)) {
						$cookies[] = trim($pair);
					}
				}
			}
		}

		return array_values(array_unique($cookies));
	}

	private function resolve_login_error_message(array $data, int $status = 400): string {
		if (! empty($data['password_change_required'])) {
			return 'Для этого аккаунта требуется смена пароля в Mediaquad DAM. Смените пароль в веб-интерфейсе и повторите вход.';
		}

		if (! empty($data['tfa_code_required'])) {
			return 'Требуется код двухфакторной аутентификации (2FA).';
		}

		$detail = isset($data['detail']) ? trim((string) $data['detail']) : '';
		$message = isset($data['message']) ? trim((string) $data['message']) : '';
		if ('' !== $detail) return $detail;
		if ('' !== $message) return $message;

		if (array_key_exists('login_success', $data) && false === $data['login_success']) {
			return 'Не удалось войти в Mediaquad DAM. Проверьте email/пароль и обязательные действия в аккаунте (смена пароля, 2FA).';
		}

		return sprintf('Не удалось выполнить вход в Mediaquad DAM (HTTP %d).', $status);
	}

	private function normalize_url(string $domain, string $path): string {
		if (preg_match('#^https?://#i', $path)) {
			return $path;
		}

		return untrailingslashit($domain) . '/' . ltrim($path, '/');
	}
}
