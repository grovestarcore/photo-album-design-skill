import Foundation
import Vision
import CoreImage

struct Box: Codable {
    let x: Double
    let y: Double
    let w: Double
    let h: Double
}

struct PhotoResult: Codable {
    let file: String
    let faces: [Box]
    let humans: [Box]
}

func detect(_ path: String) -> (faces: [Box], humans: [Box]) {
    guard let image = CIImage(contentsOf: URL(fileURLWithPath: path)) else { return ([], []) }
    var faces: [Box] = []
    var humans: [Box] = []

    let faceReq = VNDetectFaceRectanglesRequest()
    let humanReq = VNDetectHumanRectanglesRequest()
    humanReq.upperBodyOnly = false

    let handler = VNImageRequestHandler(ciImage: image, options: [:])
    try? handler.perform([faceReq, humanReq])

    for obs in (faceReq.results ?? []) {
        let b = obs.boundingBox
        faces.append(Box(x: Double(b.minX), y: Double(1 - b.maxY), w: Double(b.width), h: Double(b.height)))
    }
    for obs in (humanReq.results ?? []) {
        let b = obs.boundingBox
        humans.append(Box(x: Double(b.minX), y: Double(1 - b.maxY), w: Double(b.width), h: Double(b.height)))
    }
    return (faces, humans)
}

let args = Array(CommandLine.arguments.dropFirst())
var out: [PhotoResult] = []
for p in args {
    let r = detect(p)
    out.append(PhotoResult(file: (p as NSString).lastPathComponent, faces: r.faces, humans: r.humans))
}
let enc = JSONEncoder()
if let data = try? enc.encode(out), let s = String(data: data, encoding: .utf8) {
    print(s)
}
