# Source this file after defining the optional alias s=sheet.
_sheet_complete() {
    local current="${COMP_WORDS[COMP_CWORD]}" candidates
    if (( COMP_CWORD == 1 )); then
        candidates="$(sheet list | awk '{gsub(/,/, ""); print}') help list sync find compare cmp"
    elif [[ ${COMP_WORDS[1]} == compare || ${COMP_WORDS[1]} == cmp ]]; then
        if (( COMP_CWORD < 4 )); then
            candidates="$(sheet list | tr -d ,)"
        else
            candidates="$(sheet "${COMP_WORDS[2]}" help | awk '{sub(/  →.*/, ""); gsub(/,/, ""); print}')"
        fi
    elif (( COMP_CWORD == 3 )) && [[ ${COMP_WORDS[1]} == linux ]]; then
        candidates="$(sheet linux "${COMP_WORDS[2]}" help 2>/dev/null | awk '{sub(/  →.*/, ""); gsub(/,/, ""); print}')"
        if [[ -z $candidates ]]; then
            candidates="$(sheet linux help | awk '{sub(/  →.*/, ""); gsub(/,/, ""); print}')"
        fi
    elif [[ ${COMP_WORDS[1]} != -* && ${COMP_WORDS[1]} != find ]]; then
        candidates="$(sheet "${COMP_WORDS[1]}" help 2>/dev/null | awk '{sub(/  →.*/, ""); gsub(/,/, ""); print}') help all"
    else
        return 0
    fi
    mapfile -t COMPREPLY < <(compgen -W "$candidates" -- "$current")
}
complete -F _sheet_complete sheet
if [[ $(alias s 2>/dev/null) == "alias s='sheet'" ]]; then
    complete -F _sheet_complete s
fi
