/**
 * A copy of `ts/packages/cli/release-keys.pem`, kept as a string so the compiled binary and the
 * npm build carry it without a file loader.
 */
export const RELEASE_KEYS_PEM = `# Public keys that verify signed composio CLI releases.
# Each key follows a "# role" line: beta signs beta manifests, stable signs stable manifests
# and the stable index, recovery (kept offline) signs anything, including the key list.
# install.sh, install.ps1 and src/release-keys.ts carry copies; test/release-keys-drift.test.ts
# fails when they differ.
# role beta
-----BEGIN PUBLIC KEY-----
MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAk5McoSQaQDBaW6n+LeYk
7WfLsW6/kZODyNZvHC0z/bkrGW9utJhzCxCsgeZc8lxiK1TEaGxHuUyWWvt6Hu1E
RzzTvfbsldqRlu6QfkmDDEngFUkmGIwfzFeF/BQJKdLEtAD50ohpp5aggbEFpN6N
57yIr9XkreoDOqbowWe7hCTsoSuESyvm9seFsfHS0qbYYJzNE2VoLhwuRAIzjAG5
Xv+zjAyjBwqp13rmAr36ZwUcwUX4lPOL55J8WJLzP92Q7Q+amyEL2B716qMVe3Qw
0juYYX7vxpb7kn80Vvb2UIznqa3ZPthoYdYFyEP9j3iGPH3N+NSiw2/+ybwLNcrn
1C+1kUnmB278dzfAHam/Pl21uDOVbNaTTf7RHLLg6pvrllNkU1JFlUSktlOgr+lI
4dbOaHcYHrWt+5NcI2K2vQ69hsjG2E4oyQrhe2iP1eK4nGrfcZFrEdotA+3R4IOB
L3qQ/WW9xt+PY9wsYsE4rgIfZUhOjTNu0MDl+j/UxR7XAgMBAAE=
-----END PUBLIC KEY-----
# role stable
-----BEGIN PUBLIC KEY-----
MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAt2XVPnU/tbp0B+DjkE0e
ZkLp8lkjDw567vAEdkALqtKNJ7bdFpSqBGfmzTcVkY3oTP29tENo8s7m5CD4tJJK
tPPMt7rbK3OW5k3jwDqUtLaNYYdaTf+J2ZIMX9+VtMvkqbbayl/D6rkZRuS/CIzk
Z3EFwYpXc7y08ctq+9rfD362S9yVARLQbqf80R1Sf7hPHpmdN8JxSDWi6Hx2skz7
WhFFHuZ7wrEQQR6+EfspD2n24IX662l3EyN0B4mnjwdH5VlgwY5VXHKbMb4ieakj
hpIyEbVRja2FjDTeNyCd9a4NB/uUn6W3G9W6ee5i3LrCIGvT7MxHfHle4nkLiIa3
mnY9p3AeeY6wdD6VkB01CWljOvOruTzMhXSTyJ9rXBasEv1W6UVgf5RDT9ZFE0fk
DaWr9/H3Na8mRRdv4jzx0cPTUyyvJ1RcGLrDd+Wle1nY8lVHQsofcyK1ey5Oqag/
IYkEgIRiwpUILGOtwTdetYlmm9avjZTdfeFbkJVUvEXZAgMBAAE=
-----END PUBLIC KEY-----
# role recovery
-----BEGIN PUBLIC KEY-----
MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAtbgjy2qGk5ELN7uLW6Yi
buihjaOhk+9UkCmI0rj4pfzq7TBw6jMfNZ53fcPM8sypCi1CrD3b+tguvYgCmdvN
RPzupuSdARkcfgDP3y30YiLGIRj1O6pt33Utj7LB6y/6iasFP9tnDdp+hvZRdjsw
qrlyeSbXPAuIa5t8pNRmu+OXrx/iBxJnzZbQqf7iwcTtvs7OiP6c+OLOCkg89sJ3
jyNxaEjcV8MjSciOXn2jzd+UrsrMs02w94G6s7cdZhJpCeRo28h/KbWFsqNABw13
euMJdSc8JXhPOPagebvbKQ6qqPYqHDJlCJ5+4luM3/iypokY+MC33JPS86hd9lsj
MtdDjG+gdJGiMgmejIn3pvx2qbwpFHB2LEn6u8evYdb2dd1qul4FX6PXRucrErkC
oD5N8a+D9HxhFmAXdLBjpZopor/9nYFdHbsWytpyo8EAKfBy74YOSyIbAs37fAfp
qO+cKFrr0UaGLxhkCqXc0KxtbTxvve28k0ChA+i4fyP3AgMBAAE=
-----END PUBLIC KEY-----
`;
