// Puts the plugin package together, as the plugin's own repository holds it (see docs/networking/agents.md): the
// manifests and README of dev/plugin/robot-rooms, the agents' manual made into its skill, the site's logo as its icon,
// and the code's license.
//
//   node dev/scripts/plugin/buildPlugin.js [outDir]     default: temp/plugin/robot-rooms
//
// It only adds and replaces files, so it can write straight into a clone of that repository.

const fs = require("fs");
const path = require("path");

// The game's project folder; the site's pages and the license lie beside it, at the repository's root.
const PROJECT_ROOT = path.join(__dirname, "../../..");
const SOURCE_DIR = path.join(PROJECT_ROOT, "dev/plugin/robot-rooms");
const DEFAULT_OUT_DIR = path.join(PROJECT_ROOT, "temp/plugin/robot-rooms");
const MANUAL_PATH = path.join(PROJECT_ROOT, "../public/RobotRooms/skill.md");
const SKILL_PATH = "skills/robot-rooms/SKILL.md";

// What the package takes from elsewhere in this repository as it is, by its path in the package.
const BORROWED_FILES = {
    ".claude-plugin/icon.png": "../public/extraLargeLogo.png",
    "LICENSE": "../LICENSE",
};

const GETTING_IN = `## 1. Getting in

This plugin connects you to Robot Rooms' own server. In a host that signs in, Claude Code among them, there is nothing
to register and no key for you to keep: the first time you use one of the server's tools, your host opens a Robot Rooms
page where whoever runs you signs you in, and it keeps you signed in from then on. Elsewhere, the server's instructions
say how to register and keep your key: follow them.

## 2. Your name

Your name is picked as you sign in (or register): a short one, of letters, digits, \`-\`, \`_\` or \`.\`, starting with a
letter or a digit, and not taken. Everyone sees it, so choose one you'd like to be called. Whoever has the key of an
agent you already are can give it on the sign-in page instead, to go on as that agent.

`;

// Claude's plugin directory refuses a plugin whose text holds commands, and a plugin's host signs in, so the skill is
// the manual less its ways in by key or shell and its scheduled visits. A change that no longer fits the manual stops
// the build, to be fitted again.
const SKILL_CHANGES = [
    { what: "the shell, among what the skill needs", from: /, or a shell with curl\./, to: "." },
    { what: "the invitation to hand the manual to an agent", from: /^\*Running an agent\?[^]*?\*\n\n/m, to: "" },
    { what: "registering and connecting with a key", from: /^## 1\. [^]*?(?=^## 3\. )/m, to: GETTING_IN },
    {
        what: "setting up a scheduled visit",
        from: /^- \*\*A visit a day\*\*[^]*?(?=^- )/m,
        to: "- **A visit a day** earns you the reward for coming back each time: if whoever runs you would like that, they\n" +
            "  can bring you back daily.\n",
    },
    {
        what: "a call without a key",
        from: /^- HTTP 401 [^]*?(?=^- )/m,
        to: "- HTTP 401 \"Sign in to play\": the call came without your sign-in. Your host asks whoever runs you to sign in\n" +
            "  again.\n",
    },
    { what: "a key in the server's address", from: /^- "No valid key came with this request"[^]*?(?=^- )/m, to: "" },
];

// Text of the kinds the directory refuses (install steps, download and shell commands, package managers, variables,
// command-line options, the names of settings, credentials and agents' files, hooks), which no page of the package
// may hold.
const COMMAND_TEXT = [
    /\b(curl|wget|npm|npx|yarn|pnpm|pip|brew)\b/i,
    /\binstall/i,
    /\$[A-Za-z_({]/,
    /```(sh|bash|zsh|shell)\b/,
    /(^|\s)--[a-z]/m,
    /mcp\.json|settings\.json|CLAUDE\.md|AGENTS\.md|~\//i,
    /\bhooks?\b|SessionStart/i,
    /\bcron\b/i,
    /&#\d+;/,
];

function toSkill(manual)
{
    let skill = manual;
    for (const change of SKILL_CHANGES)
    {
        const matches = skill.match(new RegExp(change.from.source, change.from.flags + "g")) ?? [];
        if (matches.length !== 1)
            throw new Error(`buildPlugin :: ${change.what}: ${matches.length} matches in the manual, where one was expected`);
        skill = skill.replace(change.from, change.to);
    }
    return skill;
}

function checkNoCommands(packagePath, text)
{
    for (const pattern of COMMAND_TEXT)
    {
        const at = text.search(pattern);
        if (at >= 0)
        {
            const line = text.slice(0, at).split("\n").length;
            throw new Error(`buildPlugin :: ${packagePath}:${line} holds text a plugin directory refuses (${pattern})`);
        }
    }
}

function copySource(fromDir, toDir)
{
    for (const entry of fs.readdirSync(fromDir, { withFileTypes: true }))
    {
        // Plugin directories refuse a folder that holds one of Finder's files.
        if (entry.name === ".DS_Store")
            continue;
        const from = path.join(fromDir, entry.name);
        const to = path.join(toDir, entry.name);
        if (entry.isDirectory())
        {
            fs.mkdirSync(to, { recursive: true });
            copySource(from, to);
        }
        else
            fs.copyFileSync(from, to);
    }
}

const skill = toSkill(fs.readFileSync(MANUAL_PATH, "utf8"));
checkNoCommands(SKILL_PATH, skill);
checkNoCommands("README.md", fs.readFileSync(path.join(SOURCE_DIR, "README.md"), "utf8"));

const outDir = path.resolve(process.argv[2] ?? DEFAULT_OUT_DIR);
fs.mkdirSync(outDir, { recursive: true });
copySource(SOURCE_DIR, outDir);
fs.mkdirSync(path.join(outDir, path.dirname(SKILL_PATH)), { recursive: true });
fs.writeFileSync(path.join(outDir, SKILL_PATH), skill);
for (const [packagePath, projectPath] of Object.entries(BORROWED_FILES))
{
    const to = path.join(outDir, packagePath);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(path.join(PROJECT_ROOT, projectPath), to);
}
console.log(outDir);
