// Runs one command on the server over SSH and returns what it printed. This repository is public, so the server's
// address and the way into it are in dev/private/ssh_config, on the maintainer's machine alone (see
// docs/devOps/vps/basic-setup.md).
//
// Only for the scripts under dev/scripts, whose commands are fixed and reviewed. Any other command goes through `ssh`
// itself, which asks the maintainer first (see .claude/settings.json).

const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const SCRIPTS_DIR = path.join(__dirname, "..") + path.sep;
const PRIVATE_DIR = path.join(__dirname, "../../private");
const SSH_CONFIG = path.join(PRIVATE_DIR, "ssh_config");

function ssh(command, options = {})
{
    if (!require.main?.filename?.startsWith(SCRIPTS_DIR))
        throw new Error("Only a script under dev/scripts reaches the server this way. Run any other command with `ssh -F dev/private/ssh_config vps`, which asks first.");
    if (!fs.existsSync(SSH_CONFIG))
        throw new Error("dev/private/ssh_config is missing, so the server can't be reached: docs/devOps/vps/basic-setup.md says how to make it.");

    // BatchMode fails fast without an agent key instead of prompting; LogLevel=ERROR keeps banners out of the output.
    return execFileSync("ssh",
        ["-F", SSH_CONFIG, "-o", "BatchMode=yes", "-o", "ConnectTimeout=15", "-o", "LogLevel=ERROR", "vps", command],
        { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, ...options });
}

module.exports = { ssh, PRIVATE_DIR };
