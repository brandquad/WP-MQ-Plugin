<?php

if (! defined('ABSPATH')) {
	exit;
}

class MQ_WordPress_DAM_Admin {
	public function register(): void {
		add_action('admin_enqueue_scripts', array($this, 'enqueue'));
		add_action('media_buttons', array($this, 'render_classic_button'), 20);
		add_action('admin_footer', array($this, 'render_modal'));
	}

	public function enqueue(string $hook): void {
		if (! $this->should_load($hook)) {
			return;
		}

		$style_version        = file_exists(MQ_WORDPRESS_DAM_DIR . 'assets/css/mq-admin.css') ? (string) filemtime(MQ_WORDPRESS_DAM_DIR . 'assets/css/mq-admin.css') : MQ_WORDPRESS_DAM_VERSION;
		$helpers_version      = file_exists(MQ_WORDPRESS_DAM_DIR . 'assets/js/mq-modal-helpers.js') ? (string) filemtime(MQ_WORDPRESS_DAM_DIR . 'assets/js/mq-modal-helpers.js') : MQ_WORDPRESS_DAM_VERSION;
		$figma_utils_version  = file_exists(MQ_WORDPRESS_DAM_DIR . 'assets/js/mq-figma-ui-utils.js') ? (string) filemtime(MQ_WORDPRESS_DAM_DIR . 'assets/js/mq-figma-ui-utils.js') : MQ_WORDPRESS_DAM_VERSION;
		$figma_locale_version = file_exists(MQ_WORDPRESS_DAM_DIR . 'assets/js/mq-figma-ui-locales.js') ? (string) filemtime(MQ_WORDPRESS_DAM_DIR . 'assets/js/mq-figma-ui-locales.js') : MQ_WORDPRESS_DAM_VERSION;
		$app_version          = file_exists(MQ_WORDPRESS_DAM_DIR . 'assets/js/mq-admin-app.js') ? (string) filemtime(MQ_WORDPRESS_DAM_DIR . 'assets/js/mq-admin-app.js') : MQ_WORDPRESS_DAM_VERSION;

		wp_enqueue_style(
			'mq-wordpress-dam-admin',
			MQ_WORDPRESS_DAM_URL . 'assets/css/mq-admin.css',
			array(),
			$style_version
		);

		wp_enqueue_script(
			'mq-wordpress-dam-helpers',
			MQ_WORDPRESS_DAM_URL . 'assets/js/mq-modal-helpers.js',
			array(),
			$helpers_version,
			true
		);

		wp_enqueue_script(
			'mq-wordpress-dam-figma-utils',
			MQ_WORDPRESS_DAM_URL . 'assets/js/mq-figma-ui-utils.js',
			array(),
			$figma_utils_version,
			true
		);

		wp_enqueue_script(
			'mq-wordpress-dam-figma-locales',
			MQ_WORDPRESS_DAM_URL . 'assets/js/mq-figma-ui-locales.js',
			array(),
			$figma_locale_version,
			true
		);

		wp_enqueue_script(
			'mq-wordpress-dam-admin',
			MQ_WORDPRESS_DAM_URL . 'assets/js/mq-admin-app.js',
			array('wp-api-fetch', 'wp-element', 'wp-data', 'wp-blocks', 'jquery', 'mq-wordpress-dam-helpers', 'mq-wordpress-dam-figma-utils', 'mq-wordpress-dam-figma-locales'),
			$app_version,
			true
		);

		wp_localize_script(
			'mq-wordpress-dam-admin',
			'mqWordPressDam',
			array(
				'restUrl'      => esc_url_raw(rest_url('mq-dam/v1')),
				'nonce'        => wp_create_nonce('wp_rest'),
				'pluginLabel'  => __('Mediaquad DAM', 'mq-wordpress-dam'),
				'importLabel'  => __('Import from MQ', 'mq-wordpress-dam'),
				'currentScreen'=> $hook,
				'currentPostId'=> $this->detect_current_post_id(),
			)
		);
	}

	public function render_classic_button(): void {
		if (! current_user_can('upload_files')) {
			return;
		}

		echo '<button type="button" class="button mq-dam-open-trigger" data-mq-dam-source="classic-editor">' . esc_html__('Mediaquad DAM', 'mq-wordpress-dam') . '</button>';
	}

	public function render_modal(): void {
		$screen = function_exists('get_current_screen') ? get_current_screen() : null;
		if (! $screen || ! $this->should_load($screen->base) && ! $this->should_load($screen->id)) {
			return;
		}
		?>
		<div id="mq-dam-root" class="mq-dam-root" hidden>
			<div class="mq-dam-backdrop" data-mq-close="1"></div>
			<div class="mq-dam-shell" role="dialog" aria-modal="true" aria-labelledby="mq-dam-title">
				<div id="mq-dam-login-screen" class="mq-dam-screen active">
					<div class="mq-dam-card">
						<div class="mq-dam-brand">
							<div class="mq-dam-brand-badge"><img class="mq-dam-brand-logo" src="<?php echo esc_url(MQ_WORDPRESS_DAM_URL . 'assets/mediaquad-logo.png'); ?>" alt="Mediaquad logo"></div>
							<div>
								<h1 id="mq-dam-title">Mediaquad DAM</h1>
							</div>
						</div>
						<label for="mq-dam-domain">Домен</label>
						<input id="mq-dam-domain" type="text" placeholder="app.mediaquad.ru">
						<label for="mq-dam-email">Эл. почта</label>
						<input id="mq-dam-email" type="email" placeholder="name@example.com">
						<label for="mq-dam-password">Пароль</label>
						<div class="mq-dam-password-field">
							<input id="mq-dam-password" type="password" placeholder="Password">
							<button id="mq-dam-password-toggle" class="mq-dam-password-toggle" type="button" aria-label="Show password" aria-pressed="false">
								<svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
									<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"></path>
									<circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.8"></circle>
								</svg>
							</button>
						</div>
						<div id="mq-dam-code-wrap" hidden>
							<label for="mq-dam-code">2FA Code</label>
							<input id="mq-dam-code" type="text" inputmode="numeric" placeholder="Enter verification code">
						</div>
						<button id="mq-dam-login-submit" class="mq-dam-btn" type="button">Войти</button>
						<p id="mq-dam-login-error" class="mq-dam-error" hidden></p>
					</div>
				</div>
				<div id="mq-dam-app-screen" class="mq-dam-screen">
					<div class="mq-dam-app">
						<div class="mq-dam-header">
							<div class="mq-dam-app-title">
								<div class="mq-dam-brand-badge mq-dam-brand-badge-solid"><img class="mq-dam-brand-logo" src="<?php echo esc_url(MQ_WORDPRESS_DAM_URL . 'assets/mediaquad-logo.png'); ?>" alt="Mediaquad logo"></div>
								<div class="mq-dam-brand-wordmark">Mediaquad DAM</div>
								<div class="mq-dam-tab-bar mq-dam-header-nav">
									<button class="mq-dam-tab active" data-tab="files" type="button">Files</button>
									<button class="mq-dam-tab" data-tab="folders" type="button">Folders</button>
									<button class="mq-dam-tab" data-tab="collections" type="button">Collections</button>
								</div>
							</div>
							<div class="mq-dam-header-actions">
								<div class="mq-dam-account-menu">
									<button id="mq-dam-account-btn" class="mq-dam-ghost-btn mq-dam-account-btn" type="button" aria-expanded="false">Account</button>
									<div id="mq-dam-account-dropdown" class="mq-dam-account-dropdown" hidden>
										<div id="mq-dam-account-meta" class="mq-dam-account-meta"></div>
										<button id="mq-dam-logout" class="mq-dam-ghost-btn" type="button">Logout</button>
										<button class="mq-dam-ghost-btn" type="button" data-mq-close="1">Закрыть</button>
									</div>
								</div>
							</div>
						</div>
						<div class="mq-dam-toolbar">
							<input id="mq-dam-search" class="mq-dam-search" type="text" placeholder="Search">
							<button id="mq-dam-search-clear" class="mq-dam-search-clear" type="button" hidden>×</button>
							<button id="mq-dam-search-submit" class="mq-dam-ghost-btn" type="button">Search</button>
							<div id="mq-dam-ext-filter" class="mq-dam-filter" hidden>
								<button id="mq-dam-ext-filter-btn" class="mq-dam-filter-btn" type="button" aria-expanded="false">Все файлы</button>
								<div id="mq-dam-ext-filter-menu" class="mq-dam-filter-menu" hidden></div>
							</div>
							<div id="mq-dam-status-filter" class="mq-dam-filter" hidden>
								<button id="mq-dam-status-filter-btn" class="mq-dam-filter-btn" type="button" aria-expanded="false">Все статусы</button>
								<div id="mq-dam-status-filter-menu" class="mq-dam-filter-menu" hidden></div>
							</div>
							<div id="mq-dam-sort-filter" class="mq-dam-filter" hidden>
								<button id="mq-dam-sort-filter-btn" class="mq-dam-filter-btn" type="button" aria-expanded="false">Created date</button>
								<div id="mq-dam-sort-filter-menu" class="mq-dam-filter-menu" hidden></div>
							</div>
						</div>
						<div class="mq-dam-body">
							<div class="mq-dam-main">
								<div class="mq-dam-breadcrumb">
									<button id="mq-dam-back" class="mq-dam-ghost-btn" type="button" hidden>Back</button>
									<span id="mq-dam-breadcrumb-label"></span>
								</div>
								<div id="mq-dam-status" class="mq-dam-status"></div>
								<div id="mq-dam-grid" class="mq-dam-grid"></div>
							</div>
							<aside id="mq-dam-detail" class="mq-dam-detail">
								<h2 id="mq-dam-detail-title">Select an asset</h2>
								<div id="mq-dam-detail-preview" class="mq-dam-detail-preview">Preview</div>
								<div id="mq-dam-detail-meta" class="mq-dam-detail-meta"></div>
							</aside>
						</div>
						<div id="mq-dam-bulk-actions" class="mq-dam-bulk-actions" hidden>
							<button id="mq-dam-bulk-clear" class="mq-dam-bulk-clear" type="button">Сбросить</button>
							<button id="mq-dam-bulk-add" class="mq-dam-bulk-add" type="button">Добавить</button>
						</div>
						<button id="mq-dam-scroll-top" class="mq-dam-scroll-top" type="button" hidden aria-label="Прокрутить вверх">↑</button>
					</div>
				</div>
			</div>
		</div>
		<?php
	}

	private function should_load(string $hook): bool {
		$allowed = array(
			'post.php',
			'post-new.php',
			'upload.php',
			'media-new.php',
			'site-editor.php',
			'post',
			'upload',
			'media',
			'site-editor',
		);

		return in_array($hook, $allowed, true);
	}

	private function detect_current_post_id(): int {
		if (isset($_GET['post'])) {
			return absint(wp_unslash($_GET['post']));
		}

		if (isset($_POST['post_ID'])) {
			return absint(wp_unslash($_POST['post_ID']));
		}

		return 0;
	}
}
