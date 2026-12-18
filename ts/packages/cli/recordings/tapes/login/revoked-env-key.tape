Set Height 500
Source "recordings/tapes/shared-config.tape"
Set TypingSpeed 5ms
Output "recordings/svgs/login/revoked-env-key.svg"
Output "recordings/ascii/login/revoked-env-key.ascii"

Hide
Type "source recordings/fixtures/revoked-login-setup.sh"
Enter
Sleep 1s
Show
Hide
Type "# Fail when the backend revokes the key in COMPOSIO_USER_API_KEY"
Enter
Show
Type "export COMPOSIO_USER_API_KEY=uk_e2e_acme_user_key_0001"
Enter
Type `composio login --no-skill-install; echo "exit code: $?"`
Sleep 300ms
Enter
Sleep 4s
