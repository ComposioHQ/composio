Set Height 750
Source "recordings/tapes/shared-config.tape"
Set TypingSpeed 5ms
Output "recordings/svgs/login/revoked-login.svg"
Output "recordings/ascii/login/revoked-login.ascii"

Hide
Type "source recordings/fixtures/revoked-login-setup.sh"
Enter
Sleep 1s
Show
Hide
Type "# Log in again after the backend revokes the saved login"
Enter
Show
Type "composio login --no-browser --no-skill-install --yes"
Sleep 300ms
Enter
Sleep 6s
