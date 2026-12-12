import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

export function closeVerdict(pr, onMain) {
  if (pr.state !== 'MERGED') {
    return { ok: false, reason: `pull request is ${pr.state.toLowerCase()}, not merged` }
  }
  if (pr.baseRefName !== 'main') {
    return { ok: false, reason: `pull request merged into ${pr.baseRefName}, not main` }
  }
  if (!onMain) {
    return { ok: false, reason: `merge commit ${pr.mergeCommit.oid} is not on origin/main` }
  }
  return { ok: true, sha: pr.mergeCommit.oid }
}

function run(command, args) {
  return execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim()
}

function isAncestorOfMain(sha) {
  try {
    execFileSync('git', ['merge-base', '--is-ancestor', sha, 'origin/main'], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [issue, prNumber] = process.argv.slice(2)
  if (!/^\d+$/.test(issue ?? '') || !/^\d+$/.test(prNumber ?? '')) {
    process.stderr.write('usage: pnpm close-ticket <issue> <pull-request>\n')
    process.exit(2)
  }

  const pr = JSON.parse(run('gh', ['pr', 'view', prNumber, '--json', 'state,baseRefName,mergeCommit']))
  run('git', ['fetch', '--quiet', 'origin', 'main'])
  const verdict = closeVerdict(pr, pr.mergeCommit !== null && isAncestorOfMain(pr.mergeCommit.oid))

  if (!verdict.ok) {
    process.stderr.write(`close-ticket: #${issue} stays open. #${prNumber}: ${verdict.reason}.\n`)
    process.exit(1)
  }

  run('gh', ['issue', 'close', issue, '--comment', `Landed on main in #${prNumber} (${verdict.sha.slice(0, 8)}).`])
  process.stdout.write(`close-ticket: closed #${issue}. #${prNumber} merged to main as ${verdict.sha.slice(0, 8)}.\n`)
}
