/**
 * Where an emailed auth link comes back to (§R, §C).
 *
 * The confirmation email once opened `localhost:3000`: nothing in the app said
 * where to return, so GoTrue used the project's Site URL, which was whatever
 * the first developer had running. So the origin the person is on is sent with
 * every request, and the client reads the code off the link when it lands
 * (`detectSessionInUrl`).
 *
 * The value must also be in the project's redirect allow-list, or GoTrue
 * silently substitutes the Site URL and the dead link returns.
 */
export const authRedirectTo = (webOrigin: string): string => webOrigin
