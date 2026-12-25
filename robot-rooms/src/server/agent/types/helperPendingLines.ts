import SaidLine from "./saidLine";

// What one person or agent has said to a helper since it last answered them (see HelperAgentUtil).
type HelperPendingLines = {isAgent: boolean, lines: SaidLine[], lastAt: number};

export default HelperPendingLines;
