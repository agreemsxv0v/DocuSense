// Hands a file made in the page to the user.

const download = (file: File) => {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/**
 * On a computer the file is downloaded. Phone browsers instead open it over the
 * page with no way to close it, so there the share menu is used: it can save or
 * send the file, and closing it leaves the chat as it was.
 */
export const saveFile = async (data: BlobPart, type: string, name: string) => {
  const file = new File([data], name, { type })
  const isTouch = window.matchMedia('(pointer: coarse)').matches

  if (isTouch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return
    } catch (error) {
      // the menu was closed on purpose
      if ((error as Error).name === 'AbortError') return
      console.error('Could not open the share menu, downloading instead', error)
    }
  }

  download(file)
}
