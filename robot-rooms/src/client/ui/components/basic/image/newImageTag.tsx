// Tags the thumbnail of one of its map's new images (see ImageMetadata.isNew), in the corner its owner names.
export default function NewImageTag({ additionalClassNames = "" }: Props)
{
    return <span className={`absolute h-3.5 px-1 flex items-center justify-center rounded-full bg-amber-400 ring-1 ring-black/50 text-[10px] font-bold leading-none text-gray-900 pointer-events-none select-none ${additionalClassNames}`}>
        New
    </span>;
}

interface Props
{
    additionalClassNames?: string;
}
