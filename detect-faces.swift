#!/usr/bin/env swift

// Detect faces in images using the native macOS Vision framework.
//
// Usage: swift detect-faces.swift <image1> [image2 ...]
//
// Emits a JSON object to stdout keyed by image path. Bounding boxes are
// converted from Vision's normalized, bottom-left origin to absolute pixel
// coordinates with a top-left origin (matching Sharp / ImageMagick):
//
//   { "/path/a.jpg": { "width": 1200, "height": 1600,
//                      "faces": [ { "x": 410, "y": 220, "w": 380, "h": 410 } ] } }
//
// Faces are sorted largest-first so callers can take faces[0] as the subject.

import Foundation
import Vision
import CoreImage

struct FaceBox: Encodable { let x: Int; let y: Int; let w: Int; let h: Int }
struct ImageResult: Encodable { let width: Int; let height: Int; let faces: [FaceBox] }

func detect(_ path: String) -> ImageResult? {
    let url = URL(fileURLWithPath: path)
    guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
          let cgImage = CGImageSourceCreateImageAtIndex(source, 0, nil) else {
        FileHandle.standardError.write("Failed to load image: \(path)\n".data(using: .utf8)!)
        return nil
    }

    let width = cgImage.width
    let height = cgImage.height

    let request = VNDetectFaceRectanglesRequest()
    let handler = VNImageRequestHandler(cgImage: cgImage, orientation: .up, options: [:])
    do {
        try handler.perform([request])
    } catch {
        FileHandle.standardError.write("Vision failed on \(path): \(error)\n".data(using: .utf8)!)
        return ImageResult(width: width, height: height, faces: [])
    }

    let observations = request.results ?? []
    var faces: [FaceBox] = observations.map { obs in
        let bb = obs.boundingBox // normalized, origin bottom-left
        let px = Int((bb.minX * CGFloat(width)).rounded())
        let pw = Int((bb.width * CGFloat(width)).rounded())
        let ph = Int((bb.height * CGFloat(height)).rounded())
        // Flip Y: Vision's top edge is (minY + height) measured from the bottom.
        let py = Int(((1.0 - bb.maxY) * CGFloat(height)).rounded())
        return FaceBox(x: px, y: py, w: pw, h: ph)
    }
    faces.sort { $0.w * $0.h > $1.w * $1.h }
    return ImageResult(width: width, height: height, faces: faces)
}

let paths = Array(CommandLine.arguments.dropFirst())
var results: [String: ImageResult] = [:]
for path in paths {
    if let result = detect(path) { results[path] = result }
}

let encoder = JSONEncoder()
let data = try encoder.encode(results)
FileHandle.standardOutput.write(data)
