import Foundation
import Vision

// Only receive normalized pixels via stdin. Never write a student's photo to disk.
let image = FileHandle.standardInput.readDataToEndOfFile()

func read(correctSpelling: Bool) throws -> String {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.recognitionLanguages = ["en-US"]
    request.usesLanguageCorrection = correctSpelling
    request.minimumTextHeight = 0.005
    try VNImageRequestHandler(data: image, options: [:]).perform([request])
    let lines = (request.results ?? []).compactMap { observation -> String? in
        guard let item = observation.topCandidates(1).first else { return nil }
        return item.confidence < 0.5 ? item.string + " [?]" : item.string
    }
    return lines.joined(separator: "\n")
}

do {
    let original = try read(correctSpelling: false)
    let corrected = try read(correctSpelling: true)
    var result = ["text": corrected.isEmpty ? original : corrected]
    if !original.isEmpty && original != result["text"] {
        result["original"] = original
    }
    FileHandle.standardOutput.write(try JSONEncoder().encode(result))
} catch {
    exit(1)
}
