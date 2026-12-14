import { Bug, GitFork, FileDiff } from "lucide-react"

export const guide = {
  repo: "b3-fork-arena",
  title: "Fork Arena",
  summary: "See how different coding agents fix the same bug.",
  action: "Open the arena",
  steps: [
    { icon: Bug, title: "Pick a failing test", text: "Replay the example or choose a challenge for the agents." },
    { icon: GitFork, title: "Watch the race", text: "Each contender gets its own sandbox. Open a lane to see its patch and test output." },
    { icon: FileDiff, title: "Compare attempts", text: "Select a retry to see what changed and which tests passed." },
  ],
}
