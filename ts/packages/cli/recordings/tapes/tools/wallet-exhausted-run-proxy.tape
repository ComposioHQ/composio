Set Height 600
Source "recordings/tapes/shared-config.tape"
Set TypingSpeed 5ms
Output "recordings/svgs/tools/wallet-exhausted-run-proxy.svg"
Output "recordings/ascii/tools/wallet-exhausted-run-proxy.ascii"

Hide
Type "source recordings/fixtures/wallet-exhausted-setup.sh"
Enter
Sleep 1s
Show
Hide
Type "# Receive the wallet recovery error from run's proxy helper"
Enter
Show
Type `composio run 'const send = await proxy("slack"); await send("/api/test").catch(e => console.error(e.message))'`
Sleep 300ms
Enter
Sleep 4s
