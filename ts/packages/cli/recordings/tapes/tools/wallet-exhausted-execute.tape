Set Height 600
Source "recordings/tapes/shared-config.tape"
Set TypingSpeed 5ms
Output "recordings/svgs/tools/wallet-exhausted-execute.svg"
Output "recordings/ascii/tools/wallet-exhausted-execute.ascii"

Hide
Type "source recordings/fixtures/wallet-exhausted-setup.sh"
Enter
Sleep 1s
Show
Hide
Type "# Recover from an exhausted wallet during execute"
Enter
Show
Type `composio execute SLACK_SEND_MESSAGE -d '{"channel":"general","text":"hello"}' | jq -er .action_url`
Sleep 300ms
Enter
Sleep 4s
