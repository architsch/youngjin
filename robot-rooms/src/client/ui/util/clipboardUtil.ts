import { notificationMessageObservable } from "../../system/clientObservables";

const ClipboardUtil =
{
    // Copies the text and says so, calling it by its name (e.g. "room ID").
    copy: async (text: string, name: string): Promise<void> =>
    {
        try
        {
            await navigator.clipboard.writeText(text);
            notificationMessageObservable.set(`${name[0].toUpperCase()}${name.slice(1)} copied to the clipboard.`);
        }
        catch (err)
        {
            notificationMessageObservable.set(`Failed to copy the ${name}.`);
        }
    },
}

export default ClipboardUtil;
