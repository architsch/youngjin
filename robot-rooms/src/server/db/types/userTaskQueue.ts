// Runs each user's tasks one after another, in the order they were given.
export default class UserTaskQueue
{
    // The last task given for each user, while it is still under way.
    private readonly tails = new Map<string, Promise<void>>();

    // Runs a task once every one given for the user before it has finished, whether or not those succeeded. Never rejects.
    run(userID: string, task: () => Promise<unknown>): Promise<void>
    {
        const settled = this.settle(userID).then(task).then(() => {}, () => {});
        this.tails.set(userID, settled);
        void settled.then(() => {
            if (this.tails.get(userID) === settled)
                this.tails.delete(userID);
        });
        return settled;
    }

    // Once every task given for the user so far has finished.
    settle(userID: string): Promise<void>
    {
        return this.tails.get(userID) ?? Promise.resolve();
    }

    // Once everything given so far has finished, whoever it is for.
    async drain(): Promise<void>
    {
        await Promise.all([...this.tails.values()]);
    }
}
