<?php
// Copy to config.php (chmod 600, owned by the app user). deploy/install-release.sh
// generates it automatically on the first install.
return [
    'app_name' => 'Hermes',
    // Public origin of this UI, without trailing slash. Used for the Origin check.
    'base_url' => 'https://ui.example.com',
    // Fallback UI language when the browser asks for none we have: 'en' or 'de'.
    'default_lang' => 'en',

    // UI fonts. Files live under app/public/fonts/ and are served from /fonts/.
    // Omit families to offer the shipped 10 Google Fonts plus System. If you set
    // families, that list replaces the shipped set (System stays available).
    // Paths are relative to app/public/fonts/ and must be .woff2.
    'fonts' => [
        'default' => 'system',
        // 'families' => [
        //     'inter' => [
        //         'family' => 'Inter',
        //         'weight' => '100 900',
        //         'file' => [
        //             'inter/inter-latin-wght-normal.woff2',
        //             'inter/inter-latin-ext-wght-normal.woff2',
        //         ],
        //     ],
        //     'comic-neue' => [
        //         'family' => 'Comic Neue',
        //         'file' => 'comic-neue/comic-neue-latin-400-normal.woff2',
        //         'weight' => '400',
        //     ],
        // ],
    ],

    'hermes' => [
        'base_url' => 'http://127.0.0.1:8642',
        // API_SERVER_KEY from the Hermes .env. Never put this anywhere the browser can see.
        'api_key' => '',
        'connect_timeout' => 5,
        'timeout' => 600,
        // Status polls for push notifications. A silent gateway must not hold the timer.
        'push_watch_timeout' => 10,
        // The only Hermes-home file the app may read or write. Provision grants access to this path alone.
        'soul_path' => '/home/hermes/.hermes/SOUL.md',
    ],

    // Shared folder for uploads (inbox/) and files the agent sends (outbox/), created by
    // deploy/provision.sh. max_upload_mb must not exceed provision's --upload-max-mb (nginx limit).
    // work_root is the agent's project tree, shown in the Work view. Leave it empty
    // to hide that view. Set it with provision.sh --work-root, and do not point it
    // at the Hermes home or ~/.hermes. The value must match the path provision wrote
    // into nginx and open_basedir. The app can create and edit files inside this
    // directory only.
    // work_preview_max_mb caps inline previews (text, images, media, PDF).
    // Larger files stay downloadable. Existing installs without this key default to 50.
    // work_edit_max_mb caps text loaded into the editor. Larger text files stay a
    // truncated preview and cannot be saved. Keep this under nginx's client body
    // limit (8m unless you raise it). Existing installs without this key default to 2.
    'files' => [
        'root' => '/srv/kocoui/files',
        'work_root' => '',
        'max_upload_mb' => 50,
        'max_per_message' => 10,
        'work_preview_max_mb' => 50,
        'work_edit_max_mb' => 2,
    ],

    'security' => [
        // 64 hex chars (openssl rand -hex 32). Encrypts TOTP secrets at rest.
        'secret' => '',
        // Seconds without a request before the session is cleared (default 2 h).
        'session_idle' => 7200,
        // Hard cap from login, even with activity (default 12 h).
        'session_absolute' => 43200,
        // Seconds before idle/absolute expiry when the UI shows a stay-or-logout modal.
        // 0 disables the modal. Existing config.php files without this key get 120.
        'session_idle_warn' => 120,
        'login_max_attempts' => 5,
        'login_window' => 900,
    ],

    // Web Push (optional). Generate with: php bin/kocoui push:vapid
    // Leave keys empty to disable. Subject must be a mailto: or https: URL.
    'push' => [
        'vapid_subject' => 'mailto:admin@example.com',
        'vapid_public' => '',
        'vapid_private' => '',
    ],
];
