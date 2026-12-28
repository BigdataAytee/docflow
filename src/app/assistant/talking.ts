/** Whether a conversation is going on, for whoever must not end it. Fetches none of the chat. */
let going: () => boolean = () => false
export const talkingIs = (tell: () => boolean): void => {
  going = tell
}
export const talking = (): boolean => going()
