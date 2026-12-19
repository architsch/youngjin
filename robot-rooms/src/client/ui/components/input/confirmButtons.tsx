import Button from "./button";
import useConfirmArming from "../../util/confirmArming";

// The two answers a popup asking for the user's say-so ends in, one under the other.
export default function ConfirmButtons({ onConfirm, onCancel }: Props)
{
    const armed = useConfirmArming();
    const confirm = () => {
        if (armed())
            onConfirm();
    };

    return <>
        <Button name="Yes" size="md" color="green" shortcutKey="Enter" onClick={confirm}/>
        <Button name="No" size="md" onClick={onCancel}/>
    </>
}

interface Props
{
    onConfirm: () => void;
    onCancel: () => void;
}
