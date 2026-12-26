import { fitWithin } from './photo'

/** A small JPEG copy of the photo, turned the right way up, or null if the browser cannot read it. */
export const shrinkPhoto = async (file: File): Promise<File | null> => {
    try {
        // turned as the camera recorded it, so a phone photo is not sideways
        const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
        const { width, height } = fitWithin(bitmap.width, bitmap.height)
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const context = canvas.getContext('2d')
        if (!context) return null
        // a see-through PNG gets a white background instead of black
        context.fillStyle = '#ffffff'
        context.fillRect(0, 0, width, height)
        context.drawImage(bitmap, 0, 0, width, height)
        bitmap.close()

        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
        return blob ? new File([blob], 'photo.jpg', { type: 'image/jpeg' }) : null
    } catch {
        return null
    }
}
